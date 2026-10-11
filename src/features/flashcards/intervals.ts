/**
 * Interval previews for the rating buttons. Pure and client-safe (uses @/lib/srs/core only).
 */
import { applyRating, newCardFields, type CardFields } from "@/lib/srs/core";
import type { ReviewRating } from "@/types";

const RATINGS: readonly ReviewRating[] = ["again", "hard", "good", "easy"];

/** Compact human interval: "<1m", "10m", "3h", "4d", "2mo", "1.5y". */
export function formatInterval(ms: number): string {
  const min = ms / 60_000;
  if (min < 1) return "<1m";
  if (min < 60) return `${Math.round(min)}m`;
  const h = min / 60;
  if (h < 24) return `${Math.round(h)}h`;
  const d = h / 24;
  if (d < 30) return `${Math.round(d)}d`;
  if (d < 365) return `${Math.round(d / 30)}mo`;
  return `${Math.round((d / 365) * 10) / 10}y`;
}

/** Next-interval hint per rating for a card (null = never reviewed). */
export function intervalHints(review: CardFields | null, now: Date = new Date()): Record<ReviewRating, string> {
  const fields = review ?? newCardFields(now);
  const out = {} as Record<ReviewRating, string>;
  for (const r of RATINGS) {
    const next = applyRating(fields, r, now);
    out[r] = formatInterval(new Date(next.due).getTime() - now.getTime());
  }
  return out;
}
