/**
 * Template mastery levels (the per-language template pill) derived from a template review item's
 * FSRS fields. Pure and client-safe.
 *
 * "Mastered" here is a single template card being mature: isTemplateMature from @/lib/srs/core
 * (FSRS Review state, interval >= 21 days, Anki's "mature card" convention). It drives the pill
 * and the `template_mastered` feed event. Whether a whole PATTERN is mastered is a different,
 * broader score (template + problems + recognition) defined once in @/lib/mastery.
 */
import { isTemplateMature, TEMPLATE_MATURE_INTERVAL_DAYS } from "@/lib/srs/core";
import type { ReviewItem } from "@/types";

export const MATURE_INTERVAL_DAYS = TEMPLATE_MATURE_INTERVAL_DAYS;

/** ts-fsrs `State.Review`. */
const STATE_REVIEW = 2;

export type MasteryLevel = "none" | "learning" | "reviewing" | "mastered";

export type MasteryFields = Pick<ReviewItem, "state" | "scheduledDays">;

/** True when the card counts as mature (see the module comment for the threshold). */
export function isMature(item: MasteryFields | null | undefined): boolean {
  return !!item && isTemplateMature(item);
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
