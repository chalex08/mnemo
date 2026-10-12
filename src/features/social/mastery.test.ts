import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db", async () => (await import("@/test/db")).createDbModule());

import { db } from "@/db";
import { attempts, patterns, problemPatterns, reviewItems } from "@/db/schema";
import { computeMasteryByView } from "@/lib/mastery";
import { createTestPattern, createTestProblem, createTestUser, resetDb } from "@/test/db";
import { countMastered } from "./mastery-core";
import { computeMastery, computeMasteryForUsers } from "./mastery";

beforeEach(() => resetDb(db));

async function patternWithProblems(slug: string, orderIndex: number, problemCount: number) {
  const pattern = await createTestPattern(db, slug);
  await db.update(patterns).set({ orderIndex }).where(eq(patterns.id, pattern.id));
  const problems = [];
  for (let i = 0; i < problemCount; i++) {
    const p = await createTestProblem(db, `${slug}-p${i}`);
    await db.insert(problemPatterns).values({ problemId: p.id, patternId: pattern.id });
    problems.push(p);
  }
  return { pattern, problems };
}

/** A mature template card (Review state, 30-day interval). */
const mature = (userId: string, refId: string, language: "cpp" | "python") => ({
  userId,
  itemType: "template" as const,
  refId,
  language,
  state: 2,
  stability: 30,
  scheduledDays: 30,
  reps: 5,
});

describe("computeMasteryForUsers (adapter over @/lib/mastery)", () => {
  it("returns every pattern in order with zero scores for a user with no activity", async () => {
    const u = await createTestUser(db);
    await patternWithProblems("second", 20, 1);
    await patternWithProblems("first", 10, 0);
    const list = (await computeMasteryForUsers([u.userId])).get(u.userId)!;
    expect(list.map((m) => m.slug)).toEqual(["first", "second"]);
    expect(list.every((m) => m.cpp === 0 && m.python === 0 && !m.mastered.combined)).toBe(true);
    expect((await computeMasteryForUsers([])).size).toBe(0);
  });

  it("matches the shared scores and mastered flags in every view", async () => {
    const u = await createTestUser(db);
    const { pattern, problems } = await patternWithProblems("two-ptr", 10, 3);
    await db.insert(reviewItems).values(mature(u.userId, pattern.id, "cpp"));
    await db.insert(attempts).values([
      ...problems.map((p) => ({ userId: u.userId, problemId: p.id, language: "cpp" as const, outcome: "solved_clean" as const })),
      { userId: u.userId, problemId: problems[2].id, language: "python", outcome: "solved_hints" },
    ]);
    const [m] = (await computeMasteryForUsers([u.userId])).get(u.userId)!;
    const shared = await computeMasteryByView(u.userId);
    expect(m.cpp).toBe(shared.cpp[0].score / 100);
    expect(m.python).toBe(shared.python[0].score / 100);
    expect(m.cpp).toBe(0.8); // mature template + 3 clean solves
    expect(m.python).toBe(0.08); // one hinted solve of three
    expect(m.combined).toBe(0.8); // the better language
    expect(m.mastered).toEqual({ cpp: true, python: false, python2: false, combined: true });
    expect(countMastered([m], "combined")).toBe(1);
  });

  it("keeps users separate", async () => {
    const a = await createTestUser(db);
    const b = await createTestUser(db);
    const { pattern, problems } = await patternWithProblems("p", 10, 1);
    await db.insert(reviewItems).values(mature(a.userId, pattern.id, "cpp"));
    await db.insert(attempts).values({ userId: a.userId, problemId: problems[0].id, language: "cpp", outcome: "solved_clean" });
    const result = await computeMasteryForUsers([a.userId, b.userId]);
    expect(result.get(a.userId)![0].mastered.cpp).toBe(true);
    expect(result.get(b.userId)![0].mastered.cpp).toBe(false);
    expect((await computeMastery(b.userId))[0].cpp).toBe(0);
  });
});
