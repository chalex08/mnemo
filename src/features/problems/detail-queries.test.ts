import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db", async () => (await import("@/test/db")).createDbModule());

import { db } from "@/db";
import { attempts, problemPatterns } from "@/db/schema";
import { recordReview } from "@/lib/srs";
import { createTestPattern, createTestProblem, createTestUser, resetDb } from "@/test/db";
import {
  getLanguageStatuses,
  getMyAttemptDetail,
  getMyAttempts,
  getOtherLanguageSolution,
  getPastInsights,
  getProblemBySlug,
} from "./detail-queries";

beforeEach(() => resetDb(db));

describe("detail queries", () => {
  it("loads a problem with patterns, or null", async () => {
    const problem = await createTestProblem(db);
    const pattern = await createTestPattern(db);
    await db.insert(problemPatterns).values({ problemId: problem.id, patternId: pattern.id });
    const found = await getProblemBySlug(problem.slug);
    expect(found).toMatchObject({ id: problem.id, title: problem.title, patterns: [{ id: pattern.id, slug: pattern.slug }] });
    expect(await getProblemBySlug("nope")).toBeNull();
  });

  it("lists only my attempts newest first and computes per-language status", async () => {
    const me = await createTestUser(db);
    const other = await createTestUser(db);
    const problem = await createTestProblem(db);
    const t = (m: number) => new Date(Date.UTC(2026, 0, 1, 0, m));
    await db.insert(attempts).values([
      { userId: me.userId, problemId: problem.id, language: "cpp", outcome: "failed", startedAt: t(1), keyInsight: "a" },
      { userId: me.userId, problemId: problem.id, language: "cpp", outcome: "solved_hints", startedAt: t(2), keyInsight: "b", code: "cpp!" },
      { userId: me.userId, problemId: problem.id, language: "python", outcome: "solved_clean", startedAt: t(3), isMock: true },
      { userId: other.userId, problemId: problem.id, language: "python", outcome: "solved_clean", startedAt: t(4) },
    ]);
    const mine = await getMyAttempts(me.userId, problem.id);
    expect(mine.map((a) => a.startedAt.getTime())).toEqual([t(3), t(2), t(1)].map((d) => d.getTime()));
    // The list never carries insights/code; they load per attempt, owner only.
    expect(mine[1]).not.toHaveProperty("keyInsight");
    expect(mine.map((a) => a.hasDetails)).toEqual([false, true, true]);
    expect(await getMyAttemptDetail(me.userId, mine[1].id)).toMatchObject({ keyInsight: "b", code: "cpp!" });
    expect(await getMyAttemptDetail(other.userId, mine[1].id)).toBeNull();

    await recordReview(me.userId, "problem", problem.id, "again", 1000, "cpp");
    const statuses = await getLanguageStatuses(me.userId, problem.id, mine, new Date(Date.now() + 86_400_000));
    expect(statuses.cpp).toMatchObject({ attemptCount: 2, solved: true, scheduled: true, due: true });
    expect(statuses.python).toMatchObject({ attemptCount: 0, solved: false, scheduled: false, due: false, dueAt: null });

    const insights = await getPastInsights(me.userId, problem.id);
    expect(insights.map((i) => i.keyInsight)).toEqual(["b", "a"]);
    expect(await getOtherLanguageSolution(me.userId, problem.id, "python")).toMatchObject({ language: "cpp", code: "cpp!" });
    expect(await getOtherLanguageSolution(me.userId, problem.id, "cpp")).toBeNull();
  });
});
