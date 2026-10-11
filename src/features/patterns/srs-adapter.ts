/**
 * LOCAL ADAPTER — read-only batch lookups of template review items.
 *
 * `@/lib/srs` only offers single-item lookups (`getReviewItem`), which would mean 2 queries
 * per pattern on /patterns and one per friend for "Friends who've mastered this". Until
 * CR-PAT-1 in docs/CHANGE_REQUESTS.md adds batch helpers to `@/lib/srs`, these two
 * read-only selects live here. They never write: all scheduling still goes through
 * `ensureReviewItem` / `recordReview`. Swap the bodies for the lib calls once it lands.
 */
import "server-only";
import { and, eq, gte, inArray } from "drizzle-orm";
import { db } from "@/db";
import { reviewItems } from "@/db/schema";
import type { Language } from "@/types";
import { MATURE_INTERVAL_DAYS, type MasteryFields } from "./mastery";

export type TemplateItemSummary = MasteryFields & {
  refId: string;
  language: Language;
};

/** The user's template review items (optionally only for some patterns), mastery columns only. */
export async function getTemplateItems(userId: string, patternIds?: string[]): Promise<TemplateItemSummary[]> {
  if (patternIds && patternIds.length === 0) return [];
  const rows = await db
    .select({
      refId: reviewItems.refId,
      language: reviewItems.language,
      state: reviewItems.state,
      scheduledDays: reviewItems.scheduledDays,
    })
    .from(reviewItems)
    .where(
      and(
        eq(reviewItems.userId, userId),
        eq(reviewItems.itemType, "template"),
        patternIds ? inArray(reviewItems.refId, patternIds) : undefined,
      ),
    );
  // language is always set for template items (DB check constraint).
  return rows.filter((r): r is TemplateItemSummary => r.language !== null);
}

/**
 * Which of `userIds` have a mature template card for `patternId` (either language).
 * Callers must only pass ids the viewer may see (e.g. from `getFriendIds`).
 */
export async function getUsersWithMatureTemplate(
  userIds: string[],
  patternId: string,
): Promise<{ userId: string; language: Language }[]> {
  if (userIds.length === 0) return [];
  const rows = await db
    .select({ userId: reviewItems.userId, language: reviewItems.language })
    .from(reviewItems)
    .where(
      and(
        inArray(reviewItems.userId, userIds),
        eq(reviewItems.itemType, "template"),
        eq(reviewItems.refId, patternId),
        eq(reviewItems.state, 2),
        gte(reviewItems.scheduledDays, MATURE_INTERVAL_DAYS),
      ),
    );
  return rows.filter((r): r is { userId: string; language: Language } => r.language !== null);
}
