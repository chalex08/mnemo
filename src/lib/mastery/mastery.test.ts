import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db", async () => (await import("@/test/db")).createDbModule());

import { db } from "@/db";
import { attempts, patterns, problemPatterns, recognitionAttempts, recognitionItems } from "@/db/schema";
import { recordReview } from "@/lib/srs";
import { createTestPattern, createTestProblem, createTestUser, resetDb } from "@/test/db";
import { eq } from "drizzle-orm";
import { computeMastery, computeMasteryByView, computeMasteryByViewForUsers } from "./index";
import { masteryScore, templateComponent } from "./core";

const T0 = new Date("2026-09-01T10:00:00Z");
const at = (days: number) => new Date(T0.getTime() + days * 86_400_000);

beforeEach(async () => {
  await resetDb(db);
});

async function setup() {
  const user = await createTestUser(db);
  const other = await createTestUser(db);
  const p1 = await createTestPattern(db, "two-pointers");
  const p2 = await createTestPattern(db, "binary-search");
  const p3 = await createTestPattern(db, "a-untouched");
  await db.update(patterns).set({ orderIndex: 1 }).where(eq(patterns.id, p1.id));
  await db.update(patterns).set({ orderIndex: 0 }).where(eq(patterns.id, p2.id));
  await db.update(patterns).set({ orderIndex: 5 }).where(eq(patterns.id, p3.id));
  const [x, y, z, w] = [
    await createTestProblem(db, "x"),
    await createTestProblem(db, "y"),
    await createTestProblem(db, "z"),
    await createTestProblem(db, "w"),
  ];
  // p1 has 3 linked problems (x, y, z), p2 has one (w); x is also linked to p2.
  await db.insert(problemPatterns).values([
    { problemId: x.id, patternId: p1.id },
    { problemId: y.id, patternId: p1.id },
    { problemId: z.id, patternId: p1.id },
    { problemId: w.id, patternId: p2.id },
    { problemId: x.id, patternId: p2.id },
  ]);
  const [r1] = await db.insert(recognitionItems).values({ summary: "pair sum", answerPatternId: p1.id }).returning();
  return { user, other, p1, p2, p3, x, y, z, w, r1 };
}

describe("computeMasteryByView", () => {
  it("combines template, problem and recognition signals", async () => {
    const { user, other, p1, p2, p3, x, y, z, w, r1 } = await setup();

    // Template card p1/cpp with real FSRS state: learning -> review.
    const first = await recordReview(user.userId, "template", p1.id, "good", 1000, "cpp", T0);
    const second = await recordReview(user.userId, "template", p1.id, "easy", 1000, "cpp", first.item.due);
    expect(second.item.state).toBe(2);
    const cppTemplate = templateComponent(second.item);
    expect(cppTemplate).toBeGreaterThan(0);
    // p1/python: reviewed once then lapsed.
    const py1 = await recordReview(user.userId, "template", p1.id, "good", 1000, "python", T0);
    const py2 = await recordReview(user.userId, "template", p1.id, "easy", 1000, "python", py1.item.due);
    const py3 = await recordReview(user.userId, "template", p1.id, "again", 1000, "python", py2.item.due);
    expect(py3.item.state).toBe(3);
    const pyTemplate = templateComponent(py3.item);

    await db.insert(attempts).values([
      // x/cpp: failed first, then solved clean -> latest counts
      { userId: user.userId, problemId: x.id, language: "cpp", outcome: "failed", startedAt: at(1) },
      { userId: user.userId, problemId: x.id, language: "cpp", outcome: "solved_clean", startedAt: at(2), isMock: true },
      // y/cpp: solved clean first, then needed hints -> latest (hints) counts
      { userId: user.userId, problemId: y.id, language: "cpp", outcome: "solved_clean", startedAt: at(1) },
      { userId: user.userId, problemId: y.id, language: "cpp", outcome: "solved_hints", startedAt: at(3) },
      { userId: user.userId, problemId: x.id, language: "python", outcome: "read_solution", startedAt: at(2) },
      { userId: user.userId, problemId: w.id, language: "python", outcome: "solved_clean", startedAt: at(2) },
      // other user's attempts are ignored
      { userId: other.userId, problemId: z.id, language: "cpp", outcome: "solved_clean", startedAt: at(2) },
      { userId: other.userId, problemId: w.id, language: "cpp", outcome: "solved_clean", startedAt: at(2) },
    ]);

    // 25 recognition attempts: the oldest 5 correct, then 20 with 10 correct -> window is 10/20.
    await db.insert(recognitionAttempts).values(
      Array.from({ length: 25 }, (_, i) => ({
        userId: user.userId,
        itemId: r1.id,
        correct: i < 5 ? true : i % 2 === 0,
        createdAt: at(i / 24),
      })),
    );
    await db
      .insert(recognitionAttempts)
      .values(Array.from({ length: 10 }, () => ({ userId: other.userId, itemId: r1.id, correct: true })));

    const m = await computeMasteryByView(user.userId);
    expect(m.cpp.map((p) => p.slug)).toEqual(["binary-search", "two-pointers", "a-untouched"]);

    const cpp1 = m.cpp.find((p) => p.patternId === p1.id)!;
    expect(cpp1.components.template).toBeCloseTo(cppTemplate);
    expect(cpp1.components.problems).toBeCloseTo(1.6 / 3);
    expect(cpp1.components.recognition).toBeCloseTo(0.5);
    expect(cpp1.score).toBe(masteryScore(cpp1.components));
    expect(cpp1.started).toBe(true);

    const py1Row = m.python.find((p) => p.patternId === p1.id)!;
    expect(py1Row.components.template).toBeCloseTo(pyTemplate);
    expect(py1Row.components.problems).toBeCloseTo(0.2 / 3);

    // p2: 2 linked problems (w, x). cpp: x solved clean -> 1/2. python: w clean + x read_solution -> 1.2/2.
    const cpp2 = m.cpp.find((p) => p.patternId === p2.id)!;
    expect(cpp2.components).toEqual({ template: 0, problems: 0.5, recognition: 0 });
    expect(cpp2.score).toBe(20);
    const py2Row = m.python.find((p) => p.patternId === p2.id)!;
    expect(py2Row.components.problems).toBeCloseTo(0.6);
    expect(py2Row.score).toBe(24);

    // Combined = the better language per pattern.
    expect(m.combined.find((p) => p.patternId === p1.id)).toEqual(cpp1);
    expect(m.combined.find((p) => p.patternId === p2.id)).toEqual(py2Row);

    for (const view of ["cpp", "python", "combined"] as const) {
      const untouched = m[view].find((p) => p.patternId === p3.id)!;
      expect(untouched).toMatchObject({ score: 0, level: 0, mastered: false, started: false });
    }
  });

  it("computes several users in one call, each matching the single-user result", async () => {
    const { user, other, p1, x } = await setup();
    await recordReview(other.userId, "template", p1.id, "easy", 0, "cpp", T0);
    await db.insert(attempts).values([
      { userId: other.userId, problemId: x.id, language: "cpp", outcome: "solved_clean" },
      { userId: user.userId, problemId: x.id, language: "python", outcome: "solved_hints" },
    ]);
    const many = await computeMasteryByViewForUsers([user.userId, other.userId, user.userId]);
    expect(many.size).toBe(2);
    expect(many.get(user.userId)).toEqual(await computeMasteryByView(user.userId));
    expect(many.get(other.userId)).toEqual(await computeMasteryByView(other.userId));
    expect((await computeMasteryByViewForUsers([])).size).toBe(0);
  });

  it("scopes everything by user", async () => {
    const { user, other, p1, x } = await setup();
    await recordReview(other.userId, "template", p1.id, "easy", 0, "cpp", T0);
    await db.insert(attempts).values({ userId: other.userId, problemId: x.id, language: "cpp", outcome: "solved_clean" });
    const mine = await computeMasteryByView(user.userId);
    for (const view of ["cpp", "python", "combined"] as const) {
      expect(mine[view].every((p) => p.score === 0 && !p.started)).toBe(true);
    }
    const theirs = await computeMasteryByView(other.userId);
    expect(theirs.cpp.find((p) => p.patternId === p1.id)!.score).toBeGreaterThan(0);
  });

  it("computeMastery returns a single view", async () => {
    const { user, p2, w } = await setup();
    await db.insert(attempts).values({ userId: user.userId, problemId: w.id, language: "python", outcome: "solved_clean" });
    const combined = await computeMastery(user.userId);
    const python = await computeMastery(user.userId, "python");
    const cpp = await computeMastery(user.userId, "cpp");
    expect(python.find((p) => p.patternId === p2.id)!.components.problems).toBe(0.5);
    expect(cpp.find((p) => p.patternId === p2.id)!.started).toBe(false);
    expect(combined.find((p) => p.patternId === p2.id)!.components.problems).toBe(0.5);
  });

  it("works with no patterns", async () => {
    const user = await createTestUser(db);
    expect(await computeMasteryByView(user.userId)).toEqual({ cpp: [], python: [], python2: [], combined: [] });
  });
});
