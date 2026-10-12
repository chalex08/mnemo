/**
 * Pure spaced-repetition logic (FSRS via ts-fsrs). No database access, safe anywhere.
 * Feature code should use the DB functions in "@/lib/srs"; this module holds the
 * scheduler, rating mappings and Card <-> review_items row conversion.
 */
import { createEmptyCard, fsrs, Rating, State, type Card, type Grade } from "ts-fsrs";
import type {
  AttemptOutcome,
  DrillRating,
  Language,
  ReviewItem,
  ReviewItemType,
  ReviewRating,
} from "@/types";
import { LANGUAGE_IDS, isLanguage } from "@/lib/language";

/** Item types that are scheduled separately per language (C++, Python 3 and Python 2 each have their own card). */
export const LANGUAGE_ITEM_TYPES = ["template", "problem"] as const;
/** Item types that are language-neutral (one card per user). */
export const NEUTRAL_ITEM_TYPES = ["flashcard", "recognition"] as const;
export const REVIEW_ITEM_TYPES: readonly ReviewItemType[] = [
  ...LANGUAGE_ITEM_TYPES,
  ...NEUTRAL_ITEM_TYPES,
];

export type LanguageItemType = (typeof LANGUAGE_ITEM_TYPES)[number];
export type NeutralItemType = (typeof NEUTRAL_ITEM_TYPES)[number];

/** Human-friendly names for ts-fsrs `State` (stored as review_items.state). */
export type ReviewStateName = "new" | "learning" | "review" | "relearning";
export const REVIEW_STATE_NAMES: readonly ReviewStateName[] = [
  "new",
  "learning",
  "review",
  "relearning",
];

/** Shared scheduler instance (default FSRS parameters, short-term learning steps, no fuzz). */
export const scheduler = fsrs({ enable_fuzz: false });

/** True if the item type requires a language (template/problem). */
export function isLanguageItemType(t: ReviewItemType): t is LanguageItemType {
  return t === "template" || t === "problem";
}

/**
 * Validates the item type / language combination and returns the value to store in
 * review_items.language. Throws a descriptive Error when the combination is invalid.
 */
export function normalizeItemLanguage(
  itemType: ReviewItemType,
  language: Language | null | undefined,
): Language | null {
  if (!REVIEW_ITEM_TYPES.includes(itemType)) {
    throw new Error(`Unknown review item type "${String(itemType)}"`);
  }
  if (isLanguageItemType(itemType)) {
    if (!isLanguage(language)) {
      throw new Error(
        `Review items of type "${itemType}" require a language (${LANGUAGE_IDS.join(" | ")}); got ${JSON.stringify(language)}`,
      );
    }
    return language;
  }
  if (language != null) {
    throw new Error(
      `Review items of type "${itemType}" are language-neutral; omit the language (got ${JSON.stringify(language)})`,
    );
  }
  return null;
}

const RATING_TO_GRADE: Record<ReviewRating, Grade> = {
  again: Rating.Again,
  hard: Rating.Hard,
  good: Rating.Good,
  easy: Rating.Easy,
};

/** Maps a stored ReviewRating to the ts-fsrs Grade. */
export function toFsrsGrade(rating: ReviewRating): Grade {
  const grade = RATING_TO_GRADE[rating];
  if (grade === undefined) throw new Error(`Invalid review rating "${String(rating)}"`);
  return grade;
}

/** Template drill self-rating -> FSRS rating. perfect=good, minor_slip=hard, forgot=again. */
export function drillRatingToFsrs(rating: DrillRating): ReviewRating {
  switch (rating) {
    case "perfect":
      return "good";
    case "minor_slip":
      return "hard";
    case "forgot":
      return "again";
  }
}

/** Problem attempt outcome -> FSRS rating. solved_clean=good, solved_hints=hard, read_solution/failed=again. */
export function outcomeToFsrs(outcome: AttemptOutcome): ReviewRating {
  switch (outcome) {
    case "solved_clean":
      return "good";
    case "solved_hints":
      return "hard";
    case "read_solution":
    case "failed":
      return "again";
  }
}

/**
 * A template card counts as mature (the "template mastered" threshold, one definition for every
 * feature) once it is in the FSRS Review state with an interval of at least this many days.
 */
export const TEMPLATE_MATURE_INTERVAL_DAYS = 21;

/** True if the card is in the Review state with an interval of at least 21 days. */
export function isTemplateMature(item: Pick<ReviewItem, "state" | "scheduledDays">): boolean {
  return item.state === State.Review && item.scheduledDays >= TEMPLATE_MATURE_INTERVAL_DAYS;
}

/** Name of a numeric ts-fsrs state. */
export function stateName(state: number): ReviewStateName {
  return REVIEW_STATE_NAMES[state] ?? "new";
}

/** The FSRS columns of a review_items row. */
export type CardFields = Pick<
  ReviewItem,
  | "due"
  | "stability"
  | "difficulty"
  | "elapsedDays"
  | "scheduledDays"
  | "learningSteps"
  | "reps"
  | "lapses"
  | "state"
  | "lastReview"
>;

/** Converts a review_items row (or its FSRS columns) to a ts-fsrs Card. */
export function rowToCard(row: CardFields): Card {
  return {
    due: new Date(row.due),
    stability: row.stability,
    difficulty: row.difficulty,
    elapsed_days: row.elapsedDays,
    scheduled_days: row.scheduledDays,
    learning_steps: row.learningSteps,
    reps: row.reps,
    lapses: row.lapses,
    state: row.state as State,
    last_review: row.lastReview ? new Date(row.lastReview) : undefined,
  };
}

/** Converts a ts-fsrs Card to review_items FSRS column values. */
export function cardToRow(card: Card): CardFields {
  return {
    due: card.due,
    stability: card.stability,
    difficulty: card.difficulty,
    elapsedDays: Math.round(card.elapsed_days),
    scheduledDays: Math.round(card.scheduled_days),
    learningSteps: Math.round(card.learning_steps),
    reps: card.reps,
    lapses: card.lapses,
    state: card.state,
    lastReview: card.last_review ?? null,
  };
}

/** FSRS columns for a brand-new card due at `now`. */
export function newCardFields(now: Date = new Date()): CardFields {
  return cardToRow(createEmptyCard(now));
}

/** Applies one review to a card's FSRS fields and returns the next fields (pure). */
export function applyRating(row: CardFields, rating: ReviewRating, now: Date = new Date()): CardFields {
  const { card } = scheduler.next(rowToCard(row), now, toFsrsGrade(rating));
  return cardToRow(card);
}

/** Offset (ms) of `timeZone` from UTC at instant `date`. */
function tzOffsetMs(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return asUtc - (date.getTime() - date.getMilliseconds());
}

/** Start (00:00 local) of the calendar day containing `now` in `timeZone` (IANA name, default UTC). */
export function startOfDay(now: Date, timeZone = "UTC"): Date {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const midnightAsUtc = Date.UTC(get("year"), get("month") - 1, get("day"));
  let guess = midnightAsUtc - tzOffsetMs(new Date(midnightAsUtc), timeZone);
  // Re-check once in case the offset differs at the guessed instant (DST transitions).
  guess = midnightAsUtc - tzOffsetMs(new Date(guess), timeZone);
  return new Date(guess);
}

/** Start of the next calendar day in `timeZone` (exclusive end of "today"). */
export function endOfDay(now: Date, timeZone = "UTC"): Date {
  const start = startOfDay(now, timeZone);
  return startOfDay(new Date(start.getTime() + 26 * 3600_000), timeZone);
}
