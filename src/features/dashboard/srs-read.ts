/**
 * Read-only adapter pending CR (see docs/CHANGE_REQUESTS.md): @/lib/srs has no bulk reads for
 * template cards / forecast. Never write review_items here — writes go through recordReview.
 *
 * Every direct query against review_items / review_logs made by the dashboard lives in this file,
 * so it can be replaced by @/lib/srs functions once the change request lands.
 * The language/visibility rule mirrors @/lib/srs getDueItems/getReviewStats.
 */
import "server-only";
import { and, eq, gte, sql } from "drizzle-orm";
import { db } from "@/db";
import { flashcards, reviewItems, reviewLogs } from "@/db/schema";
import { flashcardJoin, visibilityFilter } from "@/features/review/srs-read";
import type { Language } from "@/types";

export type TemplateCard = { refId: string; language: Language; state: number; stability: number };

/** The user's template review items (refId = patterns.id), both languages. */
export async function getTemplateCards(userId: string): Promise<TemplateCard[]> {
  const rows = await db
    .select({
      refId: reviewItems.refId,
      language: reviewItems.language,
      state: reviewItems.state,
      stability: reviewItems.stability,
    })
    .from(reviewItems)
    .where(and(eq(reviewItems.userId, userId), eq(reviewItems.itemType, "template")));
  // language is never null for templates (DB check constraint).
  return rows.filter((r): r is TemplateCard => r.language !== null);
}

/**
 * Number of template items per language in FSRS state 2 (review) with stability >= `minStability`.
 */
export async function getMasteredTemplateCounts(
  userId: string,
  minStability: number,
): Promise<{ language: Language; count: number }[]> {
  const rows = await db
    .select({ language: reviewItems.language, count: sql<number>`count(*)::int` })
    .from(reviewItems)
    .where(
      and(
        eq(reviewItems.userId, userId),
        eq(reviewItems.itemType, "template"),
        eq(reviewItems.state, 2),
        gte(reviewItems.stability, minStability),
      ),
    )
    .groupBy(reviewItems.language);
  return rows
    .filter((r): r is { language: Language; count: number } => r.language !== null)
    .map((r) => ({ language: r.language, count: Number(r.count) }));
}

/**
 * Visible review items due before `until`, counted per local due date (YYYY-MM-DD) in `timeZone`.
 * Overdue items keep their (past) due date; fold them with fillForecast.
 * `timeZone` must already be validated (see safeTimeZone).
 */
export async function getDueCountsByLocalDate(
  userId: string,
  timeZone: string,
  until: Date,
  language?: Language,
): Promise<{ date: string; count: number }[]> {
  const rows = await db
    .select({
      date: sql<string>`to_char(${reviewItems.due} at time zone ${timeZone}, 'YYYY-MM-DD')`,
      count: sql<number>`count(*)::int`,
    })
    .from(reviewItems)
    .leftJoin(flashcards, flashcardJoin)
    .where(and(visibilityFilter(userId, language), sql`${reviewItems.due} < ${until.toISOString()}::timestamptz`))
    .groupBy(sql`1`);
  return rows.map((r) => ({ date: r.date, count: Number(r.count) }));
}

/**
 * Query builder (not executed) selecting the distinct local dates (column `day`, YYYY-MM-DD) on which
 * the user logged at least one review since `since`. Meant to be UNIONed with other activity sources.
 */
export function reviewLogLocalDatesQuery(userId: string, timeZone: string, since: Date) {
  return db
    .selectDistinct({ day: sql<string>`to_char(${reviewLogs.reviewedAt} at time zone ${timeZone}, 'YYYY-MM-DD')`.as("day") })
    .from(reviewLogs)
    .where(and(eq(reviewLogs.userId, userId), gte(reviewLogs.reviewedAt, since)));
}
