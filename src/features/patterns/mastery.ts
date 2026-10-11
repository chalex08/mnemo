/**
 * Template mastery levels derived from a template review item's FSRS fields.
 * Pure and client-safe.
 *
 * Mature threshold (used for the "mastered" indicator, "Friends who've mastered this"
 * and the `template_mastered` feed event): the card is in the FSRS Review state (2) and
 * its current interval (`scheduledDays`) is at least {@link MATURE_INTERVAL_DAYS} days.
 * This mirrors Anki's long-standing "mature card" convention (interval >= 21 days): you
 * have recalled the template correctly several times, each after a longer gap.
 */
import type { ReviewItem } from "@/types";

export const MATURE_INTERVAL_DAYS = 21;

/** ts-fsrs `State.Review`. */
const STATE_REVIEW = 2;

export type MasteryLevel = "none" | "learning" | "reviewing" | "mastered";

export type MasteryFields = Pick<ReviewItem, "state" | "scheduledDays">;

/** True when the card counts as mature (see the module comment for the threshold). */
export function isMature(item: MasteryFields | null | undefined): boolean {
  return !!item && item.state === STATE_REVIEW && item.scheduledDays >= MATURE_INTERVAL_DAYS;
}

/**
 * - `none`: no review item yet
 * - `learning`: new, learning or relearning (short intervals)
 * - `reviewing`: in review, interval below the mature threshold
 * - `mastered`: mature
 */
export function masteryLevel(item: MasteryFields | null | undefined): MasteryLevel {
  if (!item) return "none";
  if (isMature(item)) return "mastered";
  if (item.state === STATE_REVIEW) return "reviewing";
  return "learning";
}

export const MASTERY_LABELS: Record<MasteryLevel, string> = {
  none: "Not started",
  learning: "Learning",
  reviewing: "Reviewing",
  mastered: "Mastered",
};
