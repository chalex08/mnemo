import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db", async () => (await import("@/test/db")).createDbModule());

import { db } from "@/db";
import { activityEvents, attempts, patterns, problemPatterns, reviewItems } from "@/db/schema";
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

describe("computeMasteryForUsers", () => {
  it("returns every pattern in order with zero scores for a user with no activity", async () => {
    const u = await createTestUser(db);
    await patternWithProblems("second", 20, 1);
    await patternWithProblems("first", 10, 0);
    const list = (await computeMasteryForUsers([u.userId])).get(u.userId)!;
    expect(list.map((m) => m.slug)).toEqual(["first", "second"]);
    expect(list.every((m) => m.cpp === 0 && m.python === 0 && !m.mastered.combined)).toBe(true);
    expect((await computeMasteryForUsers([])).size).toBe(0);
  });

  it("scores template stability and solved problems per language", async () => {
    const u = await createTestUser(db);
    const { pattern, problems } = await patternWithProblems("two-ptr", 10, 3);
    await db.insert(reviewItems).values([
      { userId: u.userId, itemType: "template", refId: pattern.id, language: "cpp", stability: 21, reps: 3 },
      // never reviewed (reps = 0) → ignored even with a stability
      { userId: u.userId, itemType: "template", refId: pattern.id, language: "python", stability: 50, reps: 0 },
    ]);
    await db.insert(attempts).values([
      ...problems.map((p) => ({ userId: u.userId, problemId: p.id, language: "cpp" as const, outcome: "solved_clean" as const })),
      // repeat solve counts once; failed doesn't count
      { userId: u.userId, problemId: problems[0].id, language: "cpp", outcome: "solved_hints" },
      { userId: u.userId, problemId: problems[1].id, language: "python", outcome: "failed" },
      { userId: u.userId, problemId: problems[2].id, language: "python", outcome: "solved_hints" },
    ]);
    const [m] = (await computeMasteryForUsers([u.userId])).get(u.userId)!;
    expect(m.cpp).toBe(1);
    expect(m.python).toBe(0.17); // (0 + 1/3) / 2
    expect(m.mastered).toEqual({ cpp: true, python: false, combined: true });
  });

  it("applies template_mastered and pattern_mastered events", async () => {
    const u = await createTestUser(db);
    const { pattern: solo } = await patternWithProblems("solo", 10, 0);
    const { pattern: other } = await patternWithProblems("other", 20, 2);
    await db.insert(activityEvents).values([
      { userId: u.userId, type: "template_mastered", payload: { patternId: solo.id, slug: "solo", name: "solo", language: "python" } },
      { userId: u.userId, type: "pattern_mastered", payload: { patternId: other.id, slug: "other", name: "other" } },
      // malformed payload is ignored
      { userId: u.userId, type: "pattern_mastered", payload: { slug: "nope" } },
    ]);
    const list = (await computeMasteryForUsers([u.userId])).get(u.userId)!;
    const bySlug = Object.fromEntries(list.map((m) => [m.slug, m]));
    expect(bySlug.solo.mastered).toEqual({ cpp: false, python: true, combined: true });
    expect(bySlug.other.mastered).toEqual({ cpp: false, python: false, combined: true });
    expect(countMastered(list, "combined")).toBe(2);
    expect(countMastered(list, "python")).toBe(1);
    expect(countMastered(list, "cpp")).toBe(0);
  });

  it("keeps users separate", async () => {
    const a = await createTestUser(db);
    const b = await createTestUser(db);
    const { pattern } = await patternWithProblems("p", 10, 0);
    await db.insert(reviewItems).values({ userId: a.userId, itemType: "template", refId: pattern.id, language: "cpp", stability: 30, reps: 5 });
    const result = await computeMasteryForUsers([a.userId, b.userId]);
    expect(result.get(a.userId)![0].mastered.cpp).toBe(true);
    expect(result.get(b.userId)![0].mastered.cpp).toBe(false);
    expect((await computeMastery(b.userId))[0].cpp).toBe(0);
  });
});
