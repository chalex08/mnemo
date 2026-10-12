import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db", async () => (await import("@/test/db")).createDbModule());

const currentUser = vi.hoisted(() => ({ id: "" }));
vi.mock("@/lib/auth", () => ({
  getCurrentUser: async () => ({ id: currentUser.id, email: null, isAdmin: false, profile: {} }),
}));

import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { activityEvents, recognitionAttempts, recognitionItems, reviewItems, reviewLogs } from "@/db/schema";
import { createTestPattern, createTestUser, resetDb } from "@/test/db";
import { finishSprintAction, startSprintAction, submitSprintAnswerAction } from "./actions";

beforeEach(async () => {
  await resetDb(db);
});

async function setup() {
  const me = await createTestUser(db);
  currentUser.id = me.userId;
  const a = await createTestPattern(db, "two-pointers");
  const b = await createTestPattern(db, "sliding-window");
  const [itemA] = await db
    .insert(recognitionItems)
    .values({ summary: "sorted pair", answerPatternId: a.id, answerComplexity: "O(n) time, O(1) space", answerDataStructure: "Array" })
    .returning();
  const [itemB] = await db
    .insert(recognitionItems)
    .values({ summary: "longest window", answerPatternId: b.id, answerComplexity: "O(n) time, O(k) space" })
    .returning();
  return { me, a, b, itemA, itemB };
}

describe("sprint actions", () => {
  it("starts with ids + summaries only, capped to available items", async () => {
    const { a } = await setup();
    const res = await startSprintAction({ length: 10, scope: "all" });
    expect(res.requested).toBe(10);
    expect(res.items).toHaveLength(2);
    expect(Object.keys(res.items[0]).sort()).toEqual(["id", "summary"]);
    const scoped = await startSprintAction({ length: 10, scope: "patterns", patternIds: [a.id] });
    expect(scoped.items.map((i) => i.summary)).toEqual(["sorted pair"]);
    await expect(startSprintAction({ length: 10, scope: "patterns", patternIds: [] })).rejects.toThrow();
    await expect(startSprintAction({ length: 7, scope: "all" })).rejects.toThrow();
  });

  it("grades, stores the attempt and the FSRS review, then finishes once from server data", async () => {
    const { me, a, b, itemA, itemB } = await setup();

    const right = await submitSprintAnswerAction({
      itemId: itemA.id,
      chosenPatternId: a.id,
      chosenComplexity: "O(n)",
      responseMs: 5000,
      timeLimitSeconds: 45,
    });
    expect(right).toMatchObject({
      correct: true,
      patternCorrect: true,
      complexityCorrect: true,
      rating: "easy",
      answer: { patternId: a.id, patternSlug: "two-pointers", complexity: "O(n)", dataStructure: "Array" },
    });

    const wrong = await submitSprintAnswerAction({
      itemId: itemB.id,
      chosenPatternId: a.id,
      chosenComplexity: "O(n)",
      responseMs: 60_000, // over the limit: clamped to 45s
      timeLimitSeconds: 45,
    });
    expect(wrong).toMatchObject({ correct: false, patternCorrect: false, rating: "again" });

    const attempts = await db.select().from(recognitionAttempts).where(eq(recognitionAttempts.userId, me.userId));
    expect(attempts).toHaveLength(2);
    expect(attempts.find((r) => r.id === wrong.attemptId)?.responseMs).toBe(45_000);

    const items = await db
      .select()
      .from(reviewItems)
      .where(and(eq(reviewItems.userId, me.userId), eq(reviewItems.itemType, "recognition")));
    expect(items).toHaveLength(2);
    const logs = await db.select().from(reviewLogs).where(eq(reviewLogs.userId, me.userId));
    expect(logs.map((l) => l.rating).sort()).toEqual(["again", "easy"]);

    // The client can't inflate the score: only its own attempts count, duplicates are ignored.
    const other = await createTestUser(db);
    await db.insert(recognitionAttempts).values({ userId: other.userId, itemId: itemA.id, chosenPatternId: a.id, correct: true });
    const [foreign] = await db.select({ id: recognitionAttempts.id }).from(recognitionAttempts).where(eq(recognitionAttempts.userId, other.userId));

    const finish = await finishSprintAction({ attemptIds: [right.attemptId, wrong.attemptId, right.attemptId, foreign.id] });
    expect(finish).toMatchObject({ correct: 1, total: 2, pct: 50, avgResponseMs: 25_000, posted: true });
    expect(finish.minutes).toBeGreaterThanOrEqual(1);
    expect(finish.byPattern.map((p) => [p.slug, p.correct, p.attempts])).toEqual([
      ["sliding-window", 0, 1],
      ["two-pointers", 1, 1],
    ]);
    expect(finish.confusions).toEqual([
      expect.objectContaining({ actualPatternId: b.id, chosenPatternId: a.id, count: 1 }),
    ]);

    const events = await db.select().from(activityEvents).where(eq(activityEvents.userId, me.userId));
    expect(events).toHaveLength(1);
    expect(events[0].type).toBe("sprint_completed");
    expect(events[0].payload).toMatchObject({
      name: "Recognition sprint · 1/2",
      problemsSolved: 1,
      language: null, // sprints are language-neutral
      kind: "recognition",
      total: 2,
      avgResponseMs: 25_000,
      firstAttemptId: right.attemptId,
    });

    // Finishing again doesn't post twice.
    const again = await finishSprintAction({ attemptIds: [right.attemptId, wrong.attemptId] });
    expect(again.posted).toBe(false);
    expect(await db.select().from(activityEvents).where(eq(activityEvents.userId, me.userId))).toHaveLength(1);
  });

  it("treats a timeout as unanswered and rejects bad input", async () => {
    const { itemA } = await setup();
    const timeout = await submitSprintAnswerAction({
      itemId: itemA.id,
      chosenPatternId: null,
      chosenComplexity: null,
      responseMs: 30_000,
      timeLimitSeconds: 30,
    });
    expect(timeout).toMatchObject({ correct: false, rating: "again", chosenPatternId: null });

    await expect(
      submitSprintAnswerAction({ itemId: crypto.randomUUID(), chosenPatternId: null, chosenComplexity: null, responseMs: 1, timeLimitSeconds: 30 }),
    ).rejects.toThrow(/not found/);
    await expect(
      submitSprintAnswerAction({ itemId: itemA.id, chosenPatternId: crypto.randomUUID(), chosenComplexity: null, responseMs: 1, timeLimitSeconds: 30 }),
    ).rejects.toThrow(/Unknown pattern/);
    await expect(
      submitSprintAnswerAction({ itemId: itemA.id, chosenPatternId: null, chosenComplexity: "O(n^3)", responseMs: 1, timeLimitSeconds: 30 }),
    ).rejects.toThrow();
    await expect(finishSprintAction({ attemptIds: [crypto.randomUUID()] })).rejects.toThrow(/No answers/);
  });
});
