"use server";
/**
 * Server actions for inline reviews on /today (flashcards, recognition) and the recognition sprint.
 * Every action authenticates via getCurrentUser() and validates its input with zod.
 * No revalidation: the client removes reviewed items locally.
 */
import { eq } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { patterns, recognitionAttempts, reviewRatingEnum } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { recordReview } from "@/lib/srs";
import type { ReviewRating } from "@/types";

import { getRandomRecognitionItems, getRecognitionAnswer } from "./queries";
import { recognitionRating } from "./recognition";
import type { QueueRecognition, RecognitionMode, RecognitionResult } from "./types";

/** Durations above this are clamped (a review left open overnight shouldn't count as 12h). */
const MAX_DURATION_MS = 60 * 60 * 1000;

const durationSchema = z
  .number()
  .finite()
  .min(0)
  .transform((ms) => Math.min(Math.round(ms), MAX_DURATION_MS));

const flashcardInput = z.strictObject({
  flashcardId: z.uuid(),
  rating: z.enum(reviewRatingEnum.enumValues),
  durationMs: durationSchema,
});

/** Records a flashcard review (FSRS) and returns the card's next due date. */
export async function reviewFlashcardAction(input: {
  flashcardId: string;
  rating: ReviewRating;
  durationMs: number;
}): Promise<{ due: string }> {
  const user = await getCurrentUser();
  const data = flashcardInput.parse(input);
  const { item } = await recordReview(user.id, "flashcard", data.flashcardId, data.rating, data.durationMs);
  return { due: item.due.toISOString() };
}

const recognitionInput = z.strictObject({
  itemId: z.uuid(),
  chosenPatternId: z.uuid().nullable(),
  responseMs: durationSchema,
  mode: z.enum(["due", "sprint"]).default("due"),
});

/**
 * Checks a recognition answer server-side, stores a recognition_attempts row and — in "due" mode
 * only — records the auto-rated FSRS review. "sprint" mode never touches review items.
 */
export async function reviewRecognitionAction(input: {
  itemId: string;
  chosenPatternId: string | null;
  responseMs: number;
  mode?: RecognitionMode;
}): Promise<RecognitionResult> {
  const user = await getCurrentUser();
  const data = recognitionInput.parse(input);
  const answer = await getRecognitionAnswer(data.itemId);
  if (!answer) throw new Error("Recognition item not found");

  const correct = data.chosenPatternId !== null && data.chosenPatternId === answer.patternId;
  if (data.chosenPatternId !== null && !correct) {
    const [pattern] = await db
      .select({ id: patterns.id })
      .from(patterns)
      .where(eq(patterns.id, data.chosenPatternId))
      .limit(1);
    if (!pattern) throw new Error("Unknown pattern");
  }
  const rating = recognitionRating(correct, data.responseMs);

  await db.insert(recognitionAttempts).values({
    userId: user.id,
    itemId: data.itemId,
    chosenPatternId: data.chosenPatternId,
    correct,
    responseMs: data.responseMs,
  });

  if (data.mode === "due") {
    await recordReview(user.id, "recognition", data.itemId, rating, data.responseMs);
  }
  return { correct, rating, answer };
}

const sprintCount = z.int().min(1).max(20);

/** Random recognition items for an inline recognition sprint (use with mode "sprint"). */
export async function getRecognitionSprintItemsAction(count: number): Promise<QueueRecognition[]> {
  await getCurrentUser();
  const n = sprintCount.parse(count);
  return getRandomRecognitionItems(n);
}
