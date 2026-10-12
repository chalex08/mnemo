import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/db", async () => (await import("@/test/db")).createDbModule());

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { attempts, patterns, problemPatterns, reviewItems, templateDrills } from "@/db/schema";
import { ensureReviewItem } from "@/lib/srs";
import { createTestPattern, createTestProblem, createTestUser, makeFriends, resetDb } from "@/test/db";
import {
  DRILL_HISTORY_PAGE_SIZE,
  getDrillHistory,
  getFriendsWhoMastered,
  getLinkedProblems,
  listPatternsWithProgress,
} from "./queries";

beforeEach(() => resetDb(db));

async function makeMature(userId: string, patternId: string, language: "cpp" | "python") {
  const item = await ensureReviewItem(userId, "template", patternId, language);
  await db.update(reviewItems).set({ state: 2, scheduledDays: 30 }).where(eq(reviewItems.id, item.id));
}

describe("listPatternsWithProgress", () => {
  it("orders by learning order with problem counts and the user's own mastery only", async () => {
    const me = await createTestUser(db);
    const other = await createTestUser(db);
    const a = await createTestPattern(db, "a-pattern");
    const b = await createTestPattern(db, "b-pattern");
    await db.update(patterns).set({ orderIndex: 20 }).where(eq(patterns.id, a.id));
    await db.update(patterns).set({ orderIndex: 10 }).where(eq(patterns.id, b.id));
    const p1 = await createTestProblem(db);
    const p2 = await createTestProblem(db);
    await db.insert(problemPatterns).values([
      { problemId: p1.id, patternId: a.id },
      { problemId: p2.id, patternId: a.id },
    ]);
    await makeMature(me.userId, a.id, "cpp");
    await ensureReviewItem(me.userId, "template", a.id, "python");
    await makeMature(other.userId, b.id, "cpp");

    const list = await listPatternsWithProgress(me.userId);
    expect(list.map((p) => p.slug)).toEqual(["b-pattern", "a-pattern"]);
    expect(list[0]).toMatchObject({ problemCount: 0, mastery: { cpp: "none", python: "none" } });
    expect(list[1]).toMatchObject({ problemCount: 2, mastery: { cpp: "mastered", python: "learning" } });
  });
});

describe("getLinkedProblems", () => {
  it("returns the latest outcome per language for the user", async () => {
    const me = await createTestUser(db);
    const other = await createTestUser(db);
    const pattern = await createTestPattern(db);
    const problem = await createTestProblem(db);
    const unlinked = await createTestProblem(db);
    await db.insert(problemPatterns).values({ problemId: problem.id, patternId: pattern.id });
    const t = (m: number) => new Date(Date.UTC(2026, 0, 1, 0, m));
    await db.insert(attempts).values([
      { userId: me.userId, problemId: problem.id, language: "cpp", outcome: "failed", startedAt: t(1) },
      { userId: me.userId, problemId: problem.id, language: "cpp", outcome: "solved_clean", startedAt: t(2) },
      { userId: me.userId, problemId: problem.id, language: "python", outcome: "solved_hints", startedAt: t(1) },
      { userId: other.userId, problemId: problem.id, language: "cpp", outcome: "read_solution", startedAt: t(3) },
      { userId: me.userId, problemId: unlinked.id, language: "cpp", outcome: "failed", startedAt: t(3) },
    ]);
    const rows = await getLinkedProblems(me.userId, pattern.id);
    expect(rows).toHaveLength(1);
    expect(rows[0].latest.cpp?.outcome).toBe("solved_clean");
    expect(rows[0].latest.python?.outcome).toBe("solved_hints");
  });
});

describe("getFriendsWhoMastered", () => {
  it("lists accepted friends who mastered the pattern, never strangers or pending friends", async () => {
    const me = await createTestUser(db);
    const friend = await createTestUser(db, { displayName: "Ada" });
    const pending = await createTestUser(db);
    const stranger = await createTestUser(db);
    const learning = await createTestUser(db);
    const templateOnly = await createTestUser(db);
    for (const u of [friend, learning, templateOnly]) await makeFriends(db, me.userId, u.userId);
    await makeFriends(db, pending.userId, me.userId, "pending");
    const pattern = await createTestPattern(db);
    const problem = await createTestProblem(db);
    await db.insert(problemPatterns).values({ problemId: problem.id, patternId: pattern.id });
    // Mastered = mature template + clean solve of the linked problem (score 80) in that language.
    const master = async (userId: string, language: "cpp" | "python") => {
      await makeMature(userId, pattern.id, language);
      await db.insert(attempts).values({ userId, problemId: problem.id, language, outcome: "solved_clean" });
    };
    for (const u of [friend, pending, stranger]) await master(u.userId, "python");
    await master(friend.userId, "cpp");
    await makeMature(templateOnly.userId, pattern.id, "cpp"); // score 40: not mastered
    await ensureReviewItem(learning.userId, "template", pattern.id, "cpp");

    const result = await getFriendsWhoMastered(me.userId, pattern.id);
    expect(result).toEqual([
      {
        userId: friend.userId,
        username: friend.username,
        displayName: "Ada",
        avatarUrl: null,
        languages: ["cpp", "python"],
      },
    ]);
  });
});

describe("getDrillHistory", () => {
  it("pages newest first and filters by language", async () => {
    const me = await createTestUser(db);
    const other = await createTestUser(db);
    const pattern = await createTestPattern(db);
    const rows = Array.from({ length: DRILL_HISTORY_PAGE_SIZE + 2 }, (_, i) => ({
      userId: me.userId,
      patternId: pattern.id,
      language: (i % 2 ? "python" : "cpp") as "cpp" | "python",
      rating: "perfect" as const,
      createdAt: new Date(Date.UTC(2026, 0, 1, 0, i)),
    }));
    await db.insert(templateDrills).values([...rows, { ...rows[0], userId: other.userId }]);

    const page1 = await getDrillHistory(me.userId, pattern.id);
    expect(page1.rows).toHaveLength(DRILL_HISTORY_PAGE_SIZE);
    expect(page1.hasMore).toBe(true);
    expect(page1.rows[0].createdAt.getTime()).toBeGreaterThan(page1.rows[1].createdAt.getTime());
    const page2 = await getDrillHistory(me.userId, pattern.id, { page: 2 });
    expect(page2).toMatchObject({ hasMore: false });
    expect(page2.rows).toHaveLength(2);

    const py = await getDrillHistory(me.userId, pattern.id, { language: "python" });
    expect(py.rows.every((r) => r.language === "python")).toBe(true);
    expect(py.rows).toHaveLength((DRILL_HISTORY_PAGE_SIZE + 2) / 2);
  });
});
