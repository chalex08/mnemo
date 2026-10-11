import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db", async () => (await import("@/test/db")).createDbModule());
vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn() }));

import { eq } from "drizzle-orm";

import { db } from "@/db";
import { flashcards, recognitionAttempts, recognitionItems, reviewItems, reviewLogs } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { createTestPattern, createTestUser, resetDb } from "@/test/db";

import {
  getRecognitionSprintItemsAction,
  reviewFlashcardAction,
  reviewRecognitionAction,
} from "./actions";

type Profile = Awaited<ReturnType<typeof createTestUser>>;

function signIn(profile: Profile) {
  vi.mocked(getCurrentUser).mockResolvedValue({
    id: profile.userId,
    email: `${profile.username}@test.local`,
    isAdmin: false,
    profile,
  });
}

async function addRecognition(patternId: string) {
  const [row] = await db
    .insert(recognitionItems)
    .values({ summary: "sorted pair sum", answerPatternId: patternId, answerDataStructure: "Array", answerComplexity: "O(n)" })
    .returning();
  return row;
}

let user: Profile;

beforeEach(async () => {
  await resetDb(db);
  vi.mocked(getCurrentUser).mockReset();
  user = await createTestUser(db);
  signIn(user);
});

describe("reviewFlashcardAction", () => {
  it("records a review log and returns the next due date", async () => {
    const [card] = await db.insert(flashcards).values({ deck: "trigger", front: "f", back: "b" }).returning();
    const before = Date.now();
    const result = await reviewFlashcardAction({ flashcardId: card.id, rating: "good", durationMs: 4200 });

    expect(new Date(result.due).getTime()).toBeGreaterThan(before);
    const logs = await db.select().from(reviewLogs).where(eq(reviewLogs.userId, user.userId));
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ rating: "good", durationMs: 4200 });
    expect(getCurrentUser).toHaveBeenCalled();
  });

  it("rejects another user's private flashcard", async () => {
    const other = await createTestUser(db);
    const [card] = await db
      .insert(flashcards)
      .values({ deck: "trigger", front: "f", back: "b", createdBy: other.userId })
      .returning();
    await expect(reviewFlashcardAction({ flashcardId: card.id, rating: "good", durationMs: 1 })).rejects.toThrow();
  });

  it("rejects invalid input", async () => {
    const [card] = await db.insert(flashcards).values({ deck: "trigger", front: "f", back: "b" }).returning();
    await expect(reviewFlashcardAction({ flashcardId: "nope", rating: "good", durationMs: 1 })).rejects.toThrow();
    await expect(
      // @ts-expect-error invalid rating
      reviewFlashcardAction({ flashcardId: card.id, rating: "meh", durationMs: 1 }),
    ).rejects.toThrow();
    await expect(reviewFlashcardAction({ flashcardId: card.id, rating: "good", durationMs: -5 })).rejects.toThrow();
    expect(await db.select().from(reviewLogs)).toHaveLength(0);
  });
});

describe("reviewRecognitionAction", () => {
  it("rates a fast correct answer 'good' and records an attempt and a review", async () => {
    const pattern = await createTestPattern(db, "two-pointers");
    const item = await addRecognition(pattern.id);

    const result = await reviewRecognitionAction({ itemId: item.id, chosenPatternId: pattern.id, responseMs: 5000 });
    expect(result).toEqual({
      correct: true,
      rating: "good",
      answer: { patternId: pattern.id, slug: "two-pointers", name: "two-pointers", dataStructure: "Array", complexity: "O(n)" },
    });

    const attempts = await db.select().from(recognitionAttempts);
    expect(attempts).toHaveLength(1);
    expect(attempts[0]).toMatchObject({ userId: user.userId, itemId: item.id, chosenPatternId: pattern.id, correct: true, responseMs: 5000 });
    const logs = await db.select().from(reviewLogs);
    expect(logs.map((l) => l.rating)).toEqual(["good"]);
  });

  it("rates a slow correct answer 'hard'", async () => {
    const pattern = await createTestPattern(db);
    const item = await addRecognition(pattern.id);
    const result = await reviewRecognitionAction({ itemId: item.id, chosenPatternId: pattern.id, responseMs: 25_000 });
    expect(result).toMatchObject({ correct: true, rating: "hard" });
    expect((await db.select().from(reviewLogs)).map((l) => l.rating)).toEqual(["hard"]);
  });

  it("rates wrong or skipped answers 'again'", async () => {
    const pattern = await createTestPattern(db);
    const wrong = await createTestPattern(db);
    const item = await addRecognition(pattern.id);

    const r1 = await reviewRecognitionAction({ itemId: item.id, chosenPatternId: wrong.id, responseMs: 1000 });
    expect(r1).toMatchObject({ correct: false, rating: "again", answer: { patternId: pattern.id } });
    const r2 = await reviewRecognitionAction({ itemId: item.id, chosenPatternId: null, responseMs: 1000 });
    expect(r2).toMatchObject({ correct: false, rating: "again" });

    const attempts = await db.select().from(recognitionAttempts);
    expect(attempts.map((a) => a.correct)).toEqual([false, false]);
    expect((await db.select().from(reviewLogs)).map((l) => l.rating)).toEqual(["again", "again"]);
  });

  it("sprint mode records attempts but never touches review items", async () => {
    const pattern = await createTestPattern(db);
    const item = await addRecognition(pattern.id);
    const result = await reviewRecognitionAction({
      itemId: item.id,
      chosenPatternId: pattern.id,
      responseMs: 3000,
      mode: "sprint",
    });
    expect(result).toMatchObject({ correct: true, rating: "good" });
    expect(await db.select().from(recognitionAttempts)).toHaveLength(1);
    expect(await db.select().from(reviewItems)).toHaveLength(0);
    expect(await db.select().from(reviewLogs)).toHaveLength(0);
  });

  it("rejects invalid input and unknown items/patterns", async () => {
    const pattern = await createTestPattern(db);
    const item = await addRecognition(pattern.id);
    await expect(reviewRecognitionAction({ itemId: "x", chosenPatternId: null, responseMs: 1 })).rejects.toThrow();
    await expect(
      // @ts-expect-error invalid mode
      reviewRecognitionAction({ itemId: item.id, chosenPatternId: null, responseMs: 1, mode: "exam" }),
    ).rejects.toThrow();
    await expect(
      reviewRecognitionAction({ itemId: crypto.randomUUID(), chosenPatternId: null, responseMs: 1 }),
    ).rejects.toThrow(/not found/);
    await expect(
      reviewRecognitionAction({ itemId: item.id, chosenPatternId: crypto.randomUUID(), responseMs: 1 }),
    ).rejects.toThrow(/Unknown pattern/);
    expect(await db.select().from(recognitionAttempts)).toHaveLength(0);
  });
});

describe("getRecognitionSprintItemsAction", () => {
  it("returns random hydrated items and validates the count", async () => {
    const pattern = await createTestPattern(db, "sliding-window");
    for (let i = 0; i < 3; i++) await addRecognition(pattern.id);

    const items = await getRecognitionSprintItemsAction(2);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ reviewItemId: null, due: null, answer: { slug: "sliding-window" } });
    expect(await getRecognitionSprintItemsAction(20)).toHaveLength(3);

    await expect(getRecognitionSprintItemsAction(0)).rejects.toThrow();
    await expect(getRecognitionSprintItemsAction(21)).rejects.toThrow();
    await expect(getRecognitionSprintItemsAction(1.5)).rejects.toThrow();
  });
});
