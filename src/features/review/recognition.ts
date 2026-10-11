/**
 * Pure helpers for recognition reviews ("which pattern solves this?"). Client and server safe.
 */
import type { ReviewRating } from "@/types";

/** Answers slower than this (but correct) are rated "hard". */
export const RECOGNITION_SLOW_MS = 20_000;

/**
 * Auto-rating for a recognition answer:
 * correct within RECOGNITION_SLOW_MS = "good"; correct but slower = "hard"; wrong = "again".
 */
export function recognitionRating(correct: boolean, responseMs: number): ReviewRating {
  if (!correct) return "again";
  // Treat non-finite times as slow rather than rewarding them.
  if (!Number.isFinite(responseMs)) return "hard";
  return responseMs <= RECOGNITION_SLOW_MS ? "good" : "hard";
}
