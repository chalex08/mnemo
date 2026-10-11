/**
 * Read-only adapter pending CR (see docs/CHANGE_REQUESTS.md): @/lib/srs has no 'reviewed since' query.
 * Never write review_items/review_logs here — writes go through recordReview.
 *
 * Mirrors the CR-R02 signature `getItemsReviewedSince` so it can become a re-export once the CR lands,
 * and copies the language/visibility filter of @/lib/srs (private flashcards of other users and
 * deleted flashcards are hidden).
 */
import "server-only";
import { and, eq, gte, inArray, isNull, or, sql, type SQL } from "drizzle-orm";

import { db } from "@/db";
import { flashcards, reviewItems, reviewLogs } from "@/db/schema";
import type { Language, ReviewItem, ReviewItemType } from "@/types";

/** Same rule as the visibility filter in @/lib/srs (requires a left join on `flashcardJoin`). */
export function visibilityFilter(userId: string, language?: Language): SQL {
  const flashcardVisible = and(
    eq(reviewItems.itemType, "flashcard"),
    sql`${flashcards.id} is not null`,
    or(isNull(flashcards.createdBy), eq(flashcards.createdBy, userId)),
    language ? or(isNull(flashcards.language), eq(flashcards.language, language)) : undefined,
  );
  const others = language
    ? or(
        and(inArray(reviewItems.itemType, ["template", "problem"]), eq(reviewItems.language, language)),
        eq(reviewItems.itemType, "recognition"),
      )
    : inArray(reviewItems.itemType, ["template", "problem", "recognition"]);
  return and(eq(reviewItems.userId, userId), or(flashcardVisible, others))!;
}

export const flashcardJoin = and(eq(reviewItems.itemType, "flashcard"), eq(flashcards.id, reviewItems.refId));

export type ReviewedItem = ReviewItem & { lastReviewedAt: Date };

/**
 * Distinct review items of the user with at least one review_logs row at or after `since`,
 * most recently reviewed first.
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
 * Number of flashcards the user saw for the first time at or after `since`
 * (flashcard review items whose earliest review log is >= since). Used to apply the
 * daily new-card cap across visits.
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
