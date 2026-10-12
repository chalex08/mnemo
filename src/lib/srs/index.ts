/**
 * Spaced repetition — the ONLY way features read or write review_items / review_logs.
 * Server-only. Scheduling uses FSRS (ts-fsrs) with default parameters.
 *
 * Item types:
 *   - "template"   refId = patterns.id          (language REQUIRED; each language scheduled independently)
 *   - "problem"    refId = problems.id          (language REQUIRED)
 *   - "flashcard"  refId = flashcards.id        (language must be OMITTED)
 *   - "recognition" refId = recognition_items.id (language must be OMITTED)
 *
 * @example
 *   await recordReview(user.id, "problem", problem.id, outcomeToFsrs("solved_hints"), 840_000, "python");
 *   const due = await getDueItems(user.id, { language: "cpp", limit: 20 });
 */
import "server-only";
import { and, asc, eq, gte, inArray, isNull, lt, lte, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { flashcards, patterns, problems, recognitionItems, reviewItems, reviewLogs } from "@/db/schema";
import { byLanguage } from "@/lib/language";
import type { Language, ReviewItem, ReviewItemType, ReviewLog, ReviewRating } from "@/types";
import {
  applyRating,
  endOfDay,
  newCardFields,
  normalizeItemLanguage,
  REVIEW_ITEM_TYPES,
  REVIEW_STATE_NAMES,
  stateName,
  type LanguageItemType,
  type NeutralItemType,
  type ReviewStateName,
  startOfDay,
  TEMPLATE_MATURE_INTERVAL_DAYS,
} from "./core";

export {
  drillRatingToFsrs,
  outcomeToFsrs,
  rowToCard,
  cardToRow,
  stateName,
  isLanguageItemType,
  LANGUAGE_ITEM_TYPES,
  NEUTRAL_ITEM_TYPES,
  REVIEW_ITEM_TYPES,
  isTemplateMature,
  TEMPLATE_MATURE_INTERVAL_DAYS,
  type LanguageItemType,
  type NeutralItemType,
  type ReviewStateName,
} from "./core";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Executor = typeof db | Tx;

const VALID_RATINGS: readonly ReviewRating[] = ["again", "hard", "good", "easy"];

/** Throws unless the referenced content exists and is visible to the user (private flashcards). */
async function assertRefVisible(ex: Executor, userId: string, itemType: ReviewItemType, refId: string) {
  let found = false;
  switch (itemType) {
    case "template":
      found = (await ex.select({ id: patterns.id }).from(patterns).where(eq(patterns.id, refId)).limit(1)).length > 0;
      break;
    case "problem":
      found = (await ex.select({ id: problems.id }).from(problems).where(eq(problems.id, refId)).limit(1)).length > 0;
      break;
    case "recognition":
      found =
        (await ex.select({ id: recognitionItems.id }).from(recognitionItems).where(eq(recognitionItems.id, refId)).limit(1))
          .length > 0;
      break;
    case "flashcard":
      found =
        (
          await ex
            .select({ id: flashcards.id })
            .from(flashcards)
            .where(and(eq(flashcards.id, refId), or(isNull(flashcards.createdBy), eq(flashcards.createdBy, userId))))
            .limit(1)
        ).length > 0;
      break;
  }
  if (!found) throw new Error(`Cannot create review item: ${itemType} ${refId} not found`);
}

function itemKey(userId: string, itemType: ReviewItemType, refId: string, language: Language | null): SQL {
  return and(
    eq(reviewItems.userId, userId),
    eq(reviewItems.itemType, itemType),
    eq(reviewItems.refId, refId),
    language === null ? isNull(reviewItems.language) : eq(reviewItems.language, language),
  )!;
}

async function ensureIn(
  ex: Executor,
  userId: string,
  itemType: ReviewItemType,
  refId: string,
  language: Language | null | undefined,
  now: Date,
): Promise<ReviewItem> {
  const lang = normalizeItemLanguage(itemType, language);
  const where = itemKey(userId, itemType, refId, lang);
  const [existing] = await ex.select().from(reviewItems).where(where).limit(1);
  if (existing) return existing;
  await assertRefVisible(ex, userId, itemType, refId);
  await ex
    .insert(reviewItems)
    .values({ userId, itemType, refId, language: lang, ...newCardFields(now) })
    .onConflictDoNothing();
  const [row] = await ex.select().from(reviewItems).where(where).limit(1);
  if (!row) throw new Error("Failed to create review item");
  return row;
}

/**
 * Returns the user's review item for a piece of content, creating a new (due-now) card if needed.
 * Idempotent. `language` is REQUIRED for "template"/"problem" and must be OMITTED for
 * "flashcard"/"recognition" (enforced by the overloads and at runtime).
 * Throws if the content doesn't exist or is someone else's private flashcard.
 */
export async function ensureReviewItem(
  userId: string,
  itemType: LanguageItemType,
  refId: string,
  language: Language,
): Promise<ReviewItem>;
export async function ensureReviewItem(
  userId: string,
  itemType: NeutralItemType,
  refId: string,
  language?: undefined,
): Promise<ReviewItem>;
export async function ensureReviewItem(
  userId: string,
  itemType: ReviewItemType,
  refId: string,
  language?: Language,
): Promise<ReviewItem> {
  return ensureIn(db, userId, itemType, refId, language, new Date());
}

/**
 * Looks up the user's review item without creating it. Returns null if none exists.
 * Same language rules as ensureReviewItem.
 */
export async function getReviewItem(
  userId: string,
  itemType: LanguageItemType,
  refId: string,
  language: Language,
): Promise<ReviewItem | null>;
export async function getReviewItem(
  userId: string,
  itemType: NeutralItemType,
  refId: string,
  language?: undefined,
): Promise<ReviewItem | null>;
export async function getReviewItem(
  userId: string,
  itemType: ReviewItemType,
  refId: string,
  language?: Language,
): Promise<ReviewItem | null> {
  const lang = normalizeItemLanguage(itemType, language);
  const [row] = await db.select().from(reviewItems).where(itemKey(userId, itemType, refId, lang)).limit(1);
  return row ?? null;
}

export type RecordReviewResult = { item: ReviewItem; log: ReviewLog };

/**
 * Records one review: ensures the item exists, applies the FSRS rating, updates the card and
 * appends a review_logs row — all in one transaction. `durationMs` is time spent on the review.
 * Pass `now` only in tests/seeds.
 */
export async function recordReview(
  userId: string,
  itemType: LanguageItemType,
  refId: string,
  rating: ReviewRating,
  durationMs: number,
  language: Language,
  now?: Date,
): Promise<RecordReviewResult>;
export async function recordReview(
  userId: string,
  itemType: NeutralItemType,
  refId: string,
  rating: ReviewRating,
  durationMs: number,
  language?: undefined,
  now?: Date,
): Promise<RecordReviewResult>;
export async function recordReview(
  userId: string,
  itemType: ReviewItemType,
  refId: string,
  rating: ReviewRating,
  durationMs: number,
  language?: Language,
  now: Date = new Date(),
): Promise<RecordReviewResult> {
  if (!VALID_RATINGS.includes(rating)) throw new Error(`Invalid review rating "${String(rating)}"`);
  normalizeItemLanguage(itemType, language);
  const duration = Number.isFinite(durationMs) ? Math.max(0, Math.min(Math.round(durationMs), 2_147_483_647)) : 0;

  return db.transaction(async (tx) => {
    const ensured = await ensureIn(tx, userId, itemType, refId, language, now);
    // Lock the row so concurrent reviews of the same card serialize.
    const [current] = await tx.select().from(reviewItems).where(eq(reviewItems.id, ensured.id)).for("update");
    const next = applyRating(current, rating, now);
    const [item] = await tx.update(reviewItems).set(next).where(eq(reviewItems.id, current.id)).returning();
    const [log] = await tx
      .insert(reviewLogs)
      .values({ userId, reviewItemId: item.id, rating, reviewedAt: now, durationMs: duration })
      .returning();
    return { item, log };
  });
}

export type DueItemsOptions = {
  /** Max rows (default 200). */
  limit?: number;
  /** Only these item types (default: all). */
  types?: ReviewItemType[];
  /**
   * Language filter: template/problem items in this language, plus language-neutral items
   * (recognition, flashcards with null language) and syntax flashcards for this language only.
   * Omit to get everything.
   */
  language?: Language;
  /** Reference time (default: now). */
  now?: Date;
};

/**
 * Shared visibility + language filter for one user or several. Requires a left join of flashcards
 * on the item's refId (`flashcardJoin`). Flashcards that were deleted or are private to someone
 * other than the item's owner are hidden.
 */
function visibilityFilter(userId: string | readonly string[], language?: Language): SQL {
  const flashcardVisible = and(
    eq(reviewItems.itemType, "flashcard"),
    sql`${flashcards.id} is not null`,
    or(isNull(flashcards.createdBy), eq(flashcards.createdBy, reviewItems.userId)),
    language ? or(isNull(flashcards.language), eq(flashcards.language, language)) : undefined,
  );
  const others = language
    ? or(
        and(inArray(reviewItems.itemType, ["template", "problem"]), eq(reviewItems.language, language)),
        eq(reviewItems.itemType, "recognition"),
      )
    : inArray(reviewItems.itemType, ["template", "problem", "recognition"]);
  const owner = typeof userId === "string" ? eq(reviewItems.userId, userId) : inArray(reviewItems.userId, [...userId]);
  return and(owner, or(flashcardVisible, others))!;
}

const flashcardJoin = and(eq(reviewItems.itemType, "flashcard"), eq(flashcards.id, reviewItems.refId));

/**
 * Review items due at or before `now`, oldest due first.
 * Hides flashcards that were deleted or are private to another user.
 */
export async function getDueItems(userId: string, opts: DueItemsOptions = {}): Promise<ReviewItem[]> {
  const now = opts.now ?? new Date();
  const limit = Math.max(1, Math.min(opts.limit ?? 200, 1000));
  if (opts.types && opts.types.length === 0) return [];
  const rows = await db
    .select({ item: reviewItems })
    .from(reviewItems)
    .leftJoin(flashcards, flashcardJoin)
    .where(
      and(
        visibilityFilter(userId, opts.language),
        lte(reviewItems.due, now),
        opts.types ? inArray(reviewItems.itemType, opts.types) : undefined,
      ),
    )
    .orderBy(asc(reviewItems.due), asc(reviewItems.id))
    .limit(limit);
  return rows.map((r) => r.item);
}

export type ReviewStats = {
  /** Due at or before now. */
  dueNow: number;
  /** Due before the end of today (includes dueNow). */
  dueToday: number;
  total: number;
  byType: Record<ReviewItemType, { total: number; due: number }>;
  byState: Record<ReviewStateName, number>;
  /** Number of reviews (review_logs rows) recorded since the start of today. */
  reviewedToday: number;
};

export type ReviewStatsOptions = {
  now?: Date;
  /** IANA time zone used for "today" (default "UTC"). */
  timeZone?: string;
};

/**
 * Counts for dashboards. Same language filtering as getDueItems.
 * "Today" is the calendar day in `opts.timeZone` (default UTC).
 */
export async function getReviewStats(
  userId: string,
  language?: Language,
  opts: ReviewStatsOptions = {},
): Promise<ReviewStats> {
  const now = opts.now ?? new Date();
  const dayStart = startOfDay(now, opts.timeZone);
  const dayEnd = endOfDay(now, opts.timeZone);
  const filter = visibilityFilter(userId, language);
  // Raw-SQL timestamps are passed as ISO strings (postgres-js rejects Date params in raw sql).

  const grouped = await db
    .select({
      itemType: reviewItems.itemType,
      state: reviewItems.state,
      total: sql<number>`count(*)::int`,
      dueNow: sql<number>`(count(*) filter (where ${reviewItems.due} <= ${now.toISOString()}::timestamptz))::int`,
      dueToday: sql<number>`(count(*) filter (where ${reviewItems.due} < ${dayEnd.toISOString()}::timestamptz))::int`,
    })
    .from(reviewItems)
    .leftJoin(flashcards, flashcardJoin)
    .where(filter)
    .groupBy(reviewItems.itemType, reviewItems.state);

  const [reviewed] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(reviewLogs)
    .innerJoin(reviewItems, eq(reviewItems.id, reviewLogs.reviewItemId))
    .leftJoin(flashcards, flashcardJoin)
    .where(and(filter, eq(reviewLogs.userId, userId), gte(reviewLogs.reviewedAt, dayStart), lt(reviewLogs.reviewedAt, dayEnd)));

  const stats: ReviewStats = {
    dueNow: 0,
    dueToday: 0,
    total: 0,
    byType: Object.fromEntries(REVIEW_ITEM_TYPES.map((t) => [t, { total: 0, due: 0 }])) as ReviewStats["byType"],
    byState: Object.fromEntries(REVIEW_STATE_NAMES.map((s) => [s, 0])) as ReviewStats["byState"],
    reviewedToday: reviewed?.n ?? 0,
  };
  for (const g of grouped) {
    stats.total += g.total;
    stats.dueNow += g.dueNow;
    stats.dueToday += g.dueToday;
    stats.byType[g.itemType].total += g.total;
    stats.byType[g.itemType].due += g.dueNow;
    stats.byState[stateName(g.state)] += g.total;
  }
  return stats;
}

// ---------------------------------------------------------------------------
// Bulk reads (read-only; they never create items)
// ---------------------------------------------------------------------------

export type ReviewItemsFilter = {
  /** Only these item types (default: all). */
  types?: ReviewItemType[];
  /** Same language rule as getDueItems. */
  language?: Language;
  /** Only items for these refs. */
  refIds?: string[];
};

/**
 * Every review item (due or not) of one user, or of several users at once, matching the filter.
 * One query; hides deleted/private flashcards like getDueItems. Callers reading other users'
 * items must have checked canViewUserData.
 */
export async function getReviewItems(
  userId: string | readonly string[],
  opts: ReviewItemsFilter = {},
): Promise<ReviewItem[]> {
  if (typeof userId !== "string" && userId.length === 0) return [];
  if ((opts.types && opts.types.length === 0) || (opts.refIds && opts.refIds.length === 0)) return [];
  const rows = await db
    .select({ item: reviewItems })
    .from(reviewItems)
    .leftJoin(flashcards, flashcardJoin)
    .where(
      and(
        visibilityFilter(userId, opts.language),
        opts.types ? inArray(reviewItems.itemType, opts.types) : undefined,
        opts.refIds ? inArray(reviewItems.refId, opts.refIds) : undefined,
      ),
    );
  return rows.map((r) => r.item);
}

export type ReviewedItem = ReviewItem & { lastReviewedAt: Date };

/**
 * Distinct review items of the user with at least one review at or after `since`, most recently
 * reviewed first.
 */
export async function getItemsReviewedSince(
  userId: string,
  since: Date,
  opts: { types?: ReviewItemType[]; language?: Language } = {},
): Promise<ReviewedItem[]> {
  if (opts.types && opts.types.length === 0) return [];
  const rows = await db
    .select({
      item: reviewItems,
      lastReviewedAt: sql<string>`max(${reviewLogs.reviewedAt})`.as("last_reviewed_at"),
    })
    .from(reviewItems)
    .innerJoin(reviewLogs, eq(reviewLogs.reviewItemId, reviewItems.id))
    .leftJoin(flashcards, flashcardJoin)
    .where(
      and(
        visibilityFilter(userId, opts.language),
        eq(reviewLogs.userId, userId),
        gte(reviewLogs.reviewedAt, since),
        opts.types ? inArray(reviewItems.itemType, opts.types) : undefined,
      ),
    )
    .groupBy(reviewItems.id);
  return rows
    .map((r) => ({ ...r.item, lastReviewedAt: new Date(r.lastReviewedAt) }))
    .sort((a, b) => b.lastReviewedAt.getTime() - a.lastReviewedAt.getTime());
}

/**
 * Number of flashcards the user saw for the first time at or after `since` (their first review
 * is >= since). Used for the daily new-card cap across visits.
 */
export async function countNewFlashcardsIntroducedSince(userId: string, since: Date): Promise<number> {
  const firstReviews = db
    .select({
      id: reviewItems.id,
      first: sql<string>`min(${reviewLogs.reviewedAt})`.as("first_reviewed_at"),
    })
    .from(reviewItems)
    .innerJoin(reviewLogs, eq(reviewLogs.reviewItemId, reviewItems.id))
    .where(and(eq(reviewItems.userId, userId), eq(reviewItems.itemType, "flashcard")))
    .groupBy(reviewItems.id)
    .as("first_reviews");
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(firstReviews)
    .where(sql`${firstReviews.first} >= ${since.toISOString()}::timestamptz`);
  return row?.n ?? 0;
}

/**
 * Visible review items due before `until`, counted per local due date (YYYY-MM-DD) in `timeZone`
 * (a valid IANA zone). Overdue items keep their past date; callers fold them into today.
 */
export async function getDueCountsByLocalDate(
  userId: string,
  opts: { timeZone: string; until: Date; language?: Language },
): Promise<{ date: string; count: number }[]> {
  const rows = await db
    .select({
      date: sql<string>`to_char(${reviewItems.due} at time zone ${opts.timeZone}, 'YYYY-MM-DD')`,
      count: sql<number>`count(*)::int`,
    })
    .from(reviewItems)
    .leftJoin(flashcards, flashcardJoin)
    .where(
      and(visibilityFilter(userId, opts.language), sql`${reviewItems.due} < ${opts.until.toISOString()}::timestamptz`),
    )
    .groupBy(sql`1`);
  return rows.map((r) => ({ date: r.date, count: Number(r.count) }));
}

/**
 * Query builder (not executed) for the distinct local dates (column `day`, YYYY-MM-DD) on which
 * the user reviewed anything since `since`. Meant to be UNIONed with other activity sources.
 */
export function reviewLocalDatesQuery(userId: string, timeZone: string, since: Date) {
  return db
    .selectDistinct({
      day: sql<string>`to_char(${reviewLogs.reviewedAt} at time zone ${timeZone}, 'YYYY-MM-DD')`.as("day"),
    })
    .from(reviewLogs)
    .where(and(eq(reviewLogs.userId, userId), gte(reviewLogs.reviewedAt, since)));
}

/** SQL version of isTemplateMature. */
const matureTemplate = and(
  eq(reviewItems.itemType, "template"),
  eq(reviewItems.state, 2),
  gte(reviewItems.scheduledDays, TEMPLATE_MATURE_INTERVAL_DAYS),
);

/**
 * Which of `userIds` have a mature template card (isTemplateMature) for the pattern, and in which
 * language. Callers must only pass ids the viewer may see.
 */
export async function getUserIdsWithMatureTemplate(
  userIds: readonly string[],
  patternId: string,
): Promise<{ userId: string; language: Language }[]> {
  if (userIds.length === 0) return [];
  const rows = await db
    .select({ userId: reviewItems.userId, language: reviewItems.language })
    .from(reviewItems)
    .where(and(inArray(reviewItems.userId, [...userIds]), eq(reviewItems.refId, patternId), matureTemplate));
  return rows.filter((r): r is { userId: string; language: Language } => r.language !== null);
}

/** Number of mature template cards (isTemplateMature) per language. */
export async function countMatureTemplates(userId: string): Promise<Record<Language, number>> {
  const rows = await db
    .select({ language: reviewItems.language, count: sql<number>`count(*)::int` })
    .from(reviewItems)
    .where(and(eq(reviewItems.userId, userId), matureTemplate))
    .groupBy(reviewItems.language);
  const result = byLanguage(() => 0);
  for (const r of rows) if (r.language) result[r.language] = Number(r.count);
  return result;
}

/**
 * Deletes the user's review item (its logs go by cascade), e.g. when a custom flashcard is
 * deleted. Same language rules as ensureReviewItem. Returns whether a row was deleted.
 */
export async function deleteReviewItem(
  userId: string,
  itemType: ReviewItemType,
  refId: string,
  language?: Language,
): Promise<boolean> {
  const lang = normalizeItemLanguage(itemType, language);
  const rows = await db
    .delete(reviewItems)
    .where(itemKey(userId, itemType, refId, lang))
    .returning({ id: reviewItems.id });
  return rows.length > 0;
}
