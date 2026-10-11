/**
 * Next-interval previews for flashcard rating buttons. Pure and client-safe.
 */
import { applyRating, type CardFields } from "@/lib/srs/core";
import type { ReviewRating } from "@/types";

import type { SerializedCardFields } from "./types";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Compact interval label: "1m", "10m", "5h", "2d", "3mo", "1.5y". */
export function formatInterval(ms: number): string {
  if (!Number.isFinite(ms) || ms < HOUR) return `${Math.max(1, Math.round((Number.isFinite(ms) ? ms : 0) / MINUTE))}m`;
  if (ms < DAY) return `${Math.round(ms / HOUR)}h`;
  if (ms < 30 * DAY) return `${Math.round(ms / DAY)}d`;
  if (ms < 365 * DAY) return `${Math.round(ms / (30 * DAY))}mo`;
  return `${(ms / (365 * DAY)).toFixed(1).replace(/\.0$/, "")}y`;
}

/** Converts serialised card fields back to the FSRS row shape. */
export function deserializeCard(card: SerializedCardFields): CardFields {
  return {
    ...card,
    due: new Date(card.due),
    lastReview: card.lastReview ? new Date(card.lastReview) : null,
  };
}

const RATINGS: readonly ReviewRating[] = ["again", "hard", "good", "easy"];

/** Interval label per rating if the card were rated at `now`. */
export function previewIntervals(card: SerializedCardFields, now: Date): Record<ReviewRating, string> {
  const fields = deserializeCard(card);
  return Object.fromEntries(
    RATINGS.map((rating) => [rating, formatInterval(applyRating(fields, rating, now).due.getTime() - now.getTime())]),
  ) as Record<ReviewRating, string>;
}
