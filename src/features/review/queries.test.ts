import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db", async () => (await import("@/test/db")).createDbModule());

import { db } from "@/db";
import {
  challenges,
  flashcards,
  patterns,
  recognitionItems,
  reviewItems,
  reviewLogs,
} from "@/db/schema";
import { createTestPattern, createTestProblem, createTestUser, resetDb } from "@/test/db";
import type { FlashcardDeck, Language, ReviewItemType } from "@/types";

import { getPatternOptions, getPendingChallengeCount, getTodayQueue } from "./queries";

const NOW = new Date("2026-03-10T12:00:00.000Z");
const HOUR = 3_600_000;
const at = (offsetMs: number) => new Date(NOW.getTime() + offsetMs);

beforeEach(() => resetDb(db));

async function addFlashcard(opts: { deck?: FlashcardDeck; language?: Language | null; createdBy?: string | null } = {}) {
  const [row] = await db
    .insert(flashcards)
    .values({
      deck: opts.deck ?? (opts.language ? "syntax" : "trigger"),
      language: opts.language ?? null,
      front: "front?",
      back: "back!",
      createdBy: opts.createdBy ?? null,
    })
    .returning();
  return row;
}

async function addRecognition(patternId: string) {
  const [row] = await db
    .insert(recognitionItems)
    .values({ summary: "find a pair", answerPatternId: patternId, answerDataStructure: "Array", answerComplexity: "O(n)" })
    .returning();
  return row;
}

/** Inserts a review item directly (test setup only). */
async function addItem(
  userId: string,
  itemType: ReviewItemType,
  refId: string,
  due: Date,
  opts: { language?: Language; state?: number } = {},
) {
  const [row] = await db
    .insert(reviewItems)
    .values({ userId, itemType, refId, language: opts.language ?? null, due, state: opts.state ?? 0 })
    .returning();
  return row;
}

async function addLog(userId: string, reviewItemId: string, reviewedAt: Date) {
  await db.insert(reviewLogs).values({ userId, reviewItemId, rating: "good", reviewedAt, durationMs: 1000 });
}

const base = { timeZone: "UTC", newFlashcardsPerDay: 20, now: NOW } as const;

describe("getTodayQueue", () => {
  it("groups due items by type with counts, hydration and an overdue count", async () => {
    const user = await createTestUser(db);
    const pattern = await createTestPattern(db, "two-pointers");
    const problem = await createTestProblem(db, "two-sum");
    const card = await addFlashcard();
    const recog = await addRecognition(pattern.id);

    await addItem(user.userId, "flashcard", card.id, at(-HOUR), { state: 2 });
    await addItem(user.userId, "recognition", recog.id, at(-30 * HOUR), { state: 2 }); // yesterday -> overdue
    await addItem(user.userId, "template", pattern.id, at(8 * HOUR), { language: "cpp", state: 2 }); // later today
    await addItem(user.userId, "problem", problem.id, at(13 * HOUR), { language: "cpp", state: 2 }); // tomorrow

    const q = await getTodayQueue(user.userId, { ...base, language: "cpp" });

    expect(q.dayStart).toBe("2026-03-10T00:00:00.000Z");
    expect(q.dayEnd).toBe("2026-03-11T00:00:00.000Z");
    expect(q.flashcards).toHaveLength(1);
    expect(q.flashcards[0]).toMatchObject({ flashcardId: card.id, front: "front?", back: "back!", deck: "trigger", isNew: false });
    expect(q.recognition).toHaveLength(1);
    expect(q.recognition[0]).toMatchObject({
      itemId: recog.id,
      summary: "find a pair",
      overdue: true,
      answer: { patternId: pattern.id, slug: "two-pointers", dataStructure: "Array", complexity: "O(n)" },
    });
    expect(q.templates).toHaveLength(1);
    expect(q.templates[0]).toMatchObject({
      slug: "two-pointers",
      language: "cpp",
      done: false,
      href: "/drills?pattern=two-pointers&language=cpp&from=today",
    });
    expect(q.problems).toHaveLength(0);
    expect(q.counts).toMatchObject({
      flashcards: { pending: 1, done: 0 },
      recognition: { pending: 1, done: 0 },
      templates: { pending: 1, done: 0 },
      problems: { pending: 0, done: 0 },
      total: 3,
      done: 0,
    });
    expect(q.overdue).toBe(1);
  });

  it("filters by language, or keeps both", async () => {
    const user = await createTestUser(db);
    const pattern = await createTestPattern(db);
    const problem = await createTestProblem(db, "p1");
    const neutral = await addFlashcard();
    const cppCard = await addFlashcard({ language: "cpp" });
    const pyCard = await addFlashcard({ language: "python" });
    for (const c of [neutral, cppCard, pyCard]) await addItem(user.userId, "flashcard", c.id, at(-HOUR), { state: 2 });
    await addItem(user.userId, "template", pattern.id, at(-HOUR), { language: "cpp", state: 2 });
    await addItem(user.userId, "template", pattern.id, at(-HOUR), { language: "python", state: 2 });
    await addItem(user.userId, "problem", problem.id, at(-HOUR), { language: "python", state: 2 });

    const cpp = await getTodayQueue(user.userId, { ...base, language: "cpp" });
    expect(cpp.flashcards.map((f) => f.flashcardId).sort()).toEqual([neutral.id, cppCard.id].sort());
    expect(cpp.templates.map((t) => t.language)).toEqual(["cpp"]);
    expect(cpp.problems).toHaveLength(0);

    const both = await getTodayQueue(user.userId, { ...base, language: "both" });
    expect(both.flashcards).toHaveLength(3);
    expect(both.templates.map((t) => t.language).sort()).toEqual(["cpp", "python"]);
    expect(both.problems).toHaveLength(1);
    expect(both.problems[0]).toMatchObject({ href: "/problems/p1?language=python&from=today", difficulty: "easy" });
    expect(both.counts.total).toBe(6);
  });

  it("caps new flashcards, counting cards first seen today", async () => {
    const user = await createTestUser(db);
    for (let i = 0; i < 5; i++) {
      const c = await addFlashcard();
      await addItem(user.userId, "flashcard", c.id, at(-HOUR - i * 1000), { state: 0 });
    }
    const reviewCard = await addFlashcard();
    await addItem(user.userId, "flashcard", reviewCard.id, at(-HOUR), { state: 2 });

    const q = await getTodayQueue(user.userId, { ...base, language: "cpp", newFlashcardsPerDay: 3 });
    expect(q.flashcards).toHaveLength(4);
    expect(q.counts.newFlashcards).toBe(3);
    expect(q.counts.newFlashcardsDeferred).toBe(2);

    // A card first reviewed today uses up one slot; one reviewed before today too doesn't.
    const seenToday = await addFlashcard();
    const seenItem = await addItem(user.userId, "flashcard", seenToday.id, at(48 * HOUR), { state: 1 });
    await addLog(user.userId, seenItem.id, at(-2 * HOUR));
    const old = await addFlashcard();
    const oldItem = await addItem(user.userId, "flashcard", old.id, at(48 * HOUR), { state: 2 });
    await addLog(user.userId, oldItem.id, at(-48 * HOUR));
    await addLog(user.userId, oldItem.id, at(-HOUR));

    const q2 = await getTodayQueue(user.userId, { ...base, language: "cpp", newFlashcardsPerDay: 3 });
    expect(q2.counts.newFlashcards).toBe(2);
    expect(q2.counts.newFlashcardsDeferred).toBe(3);

    const none = await getTodayQueue(user.userId, { ...base, language: "cpp", newFlashcardsPerDay: 0 });
    expect(none.flashcards.map((f) => f.flashcardId)).toEqual([reviewCard.id]);
  });

  it("excludes flashcards private to other users", async () => {
    const user = await createTestUser(db);
    const other = await createTestUser(db);
    const mine = await addFlashcard({ createdBy: user.userId });
    const theirs = await addFlashcard({ createdBy: other.userId });
    await addItem(user.userId, "flashcard", mine.id, at(-HOUR), { state: 2 });
    await addItem(user.userId, "flashcard", theirs.id, at(-HOUR), { state: 2 });

    const q = await getTodayQueue(user.userId, { ...base, language: "both" });
    expect(q.flashcards.map((f) => f.flashcardId)).toEqual([mine.id]);
  });

  it("includes templates/problems reviewed today as done rows", async () => {
    const user = await createTestUser(db);
    const p1 = await createTestPattern(db, "a");
    const p2 = await createTestPattern(db, "b");
    const prob = await createTestProblem(db, "x");

    const doneTemplate = await addItem(user.userId, "template", p1.id, at(72 * HOUR), { language: "cpp", state: 2 });
    await addLog(user.userId, doneTemplate.id, at(-4 * HOUR));
    const yesterday = await addItem(user.userId, "template", p2.id, at(72 * HOUR), { language: "cpp", state: 2 });
    await addLog(user.userId, yesterday.id, at(-20 * HOUR));
    // Due (relearning, overdue) but already reviewed today -> done, not overdue.
    const doneProblem = await addItem(user.userId, "problem", prob.id, at(-30 * HOUR), { language: "cpp", state: 3 });
    await addLog(user.userId, doneProblem.id, at(-HOUR));
    const pending = await addItem(user.userId, "template", p2.id, at(-HOUR), { language: "python", state: 2 });
    // Other-language done rows are filtered out.
    const pyDone = await addItem(user.userId, "template", p1.id, at(72 * HOUR), { language: "python", state: 2 });
    await addLog(user.userId, pyDone.id, at(-HOUR));

    const cpp = await getTodayQueue(user.userId, { ...base, language: "cpp" });
    expect(cpp.templates.map((t) => [t.reviewItemId, t.done])).toEqual([[doneTemplate.id, true]]);
    expect(cpp.problems.map((p) => [p.reviewItemId, p.done, p.overdue])).toEqual([[doneProblem.id, true, false]]);
    expect(cpp.counts).toMatchObject({ templates: { pending: 0, done: 1 }, problems: { pending: 0, done: 1 }, done: 2, total: 2 });
    expect(cpp.overdue).toBe(0);

    const both = await getTodayQueue(user.userId, { ...base, language: "both" });
    // Pending first, then done.
    expect(both.templates[0].reviewItemId).toBe(pending.id);
    expect(both.templates.slice(1).every((t) => t.done)).toBe(true);
    expect(both.counts.templates).toEqual({ pending: 1, done: 2 });
  });

  it("uses the time zone for the day boundary", async () => {
    const user = await createTestUser(db);
    const a = await addFlashcard();
    const b = await addFlashcard();
    const c = await addFlashcard();
    const p = await createTestPattern(db);
    // Sydney (UTC+11 in March): local now is 2026-03-10 23:00; today = [03-09T13:00Z, 03-10T13:00Z).
    await addItem(user.userId, "flashcard", a.id, new Date("2026-03-10T12:30:00Z"), { state: 2 }); // today in both
    await addItem(user.userId, "flashcard", b.id, new Date("2026-03-10T14:00:00Z"), { state: 2 }); // tomorrow in Sydney
    await addItem(user.userId, "flashcard", c.id, new Date("2026-03-09T14:00:00Z"), { state: 2 }); // overdue in UTC only
    const t = await addItem(user.userId, "template", p.id, at(72 * HOUR), { language: "cpp", state: 2 });
    await addLog(user.userId, t.id, new Date("2026-03-09T20:00:00Z")); // today in Sydney, yesterday in UTC

    const syd = await getTodayQueue(user.userId, { ...base, language: "cpp", timeZone: "Australia/Sydney" });
    expect(syd.dayStart).toBe("2026-03-09T13:00:00.000Z");
    expect(syd.flashcards.map((f) => f.flashcardId).sort()).toEqual([a.id, c.id].sort());
    expect(syd.overdue).toBe(0);
    expect(syd.templates.map((x) => x.done)).toEqual([true]);

    const utc = await getTodayQueue(user.userId, { ...base, language: "cpp" });
    expect(utc.flashcards).toHaveLength(3);
    expect(utc.overdue).toBe(1);
    expect(utc.templates).toHaveLength(0);
  });

  it("returns an empty queue when nothing is due", async () => {
    const user = await createTestUser(db);
    const q = await getTodayQueue(user.userId, { ...base, language: "cpp" });
    expect(q.counts.total).toBe(0);
    expect(q.overdue).toBe(0);
  });
});

describe("getPendingChallengeCount", () => {
  it("counts pending challenges sent to the user", async () => {
    const me = await createTestUser(db);
    const friend = await createTestUser(db);
    const problem = await createTestProblem(db);
    await db.insert(challenges).values([
      { fromUserId: friend.userId, toUserId: me.userId, problemId: problem.id },
      { fromUserId: friend.userId, toUserId: me.userId, problemId: problem.id, language: "cpp" },
      { fromUserId: friend.userId, toUserId: me.userId, problemId: problem.id, status: "accepted" },
      { fromUserId: me.userId, toUserId: friend.userId, problemId: problem.id },
    ]);
    expect(await getPendingChallengeCount(me.userId)).toBe(2);
    expect(await getPendingChallengeCount(friend.userId)).toBe(1);
  });
});

describe("getPatternOptions", () => {
  it("lists patterns in learning order", async () => {
    await db.insert(patterns).values([
      { slug: "late", name: "Late", category: "c", summary: "s", orderIndex: 20 },
      { slug: "early", name: "Early", category: "c", summary: "s", orderIndex: 10 },
    ]);
    const options = await getPatternOptions();
    expect(options.map((o) => o.slug)).toEqual(["early", "late"]);
    expect(Object.keys(options[0]).sort()).toEqual(["id", "name", "slug"]);
  });
});
