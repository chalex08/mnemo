/**
 * Saving a template drill: the drill row, the FSRS review (via @/lib/srs) and feed events
 * (via @/lib/activity). Server-only; `submitDrillAction` authenticates and calls `saveDrill`.
 */
import "server-only";
import { and, eq, gte, sql } from "drizzle-orm";
import { db } from "@/db";
import { activityEvents, patterns, templateDrills } from "@/db/schema";
import { recordActivity } from "@/lib/activity";
import { drillRatingToFsrs, getReviewItem, recordReview } from "@/lib/srs";
import { startOfDay } from "@/lib/srs/core";
import type { ActivityType, DrillRating, Language } from "@/types";
import { isMature, masteryLevel, type MasteryLevel } from "@/features/patterns/mastery";

export type SaveDrillInput = {
  patternId: string;
  language: Language;
  code: string;
  rating: DrillRating;
  durationSeconds: number;
  /** IANA zone used for the "one drill_completed per pattern and language per day" rule. */
  timeZone?: string;
};

export type SaveDrillResult = {
  drillId: string;
  slug: string;
  mastery: MasteryLevel;
  /** Next due date of the template card. */
  due: Date;
  posted: { drillCompleted: boolean; templateMastered: boolean; patternMastered: boolean };
};

/** Max stored drill duration (matches the study-session cap). */
export const MAX_DRILL_SECONDS = 4 * 60 * 60;

export function safeTimeZone(tz: string | undefined): string {
  if (!tz) return "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return tz;
  } catch {
    return "UTC";
  }
}

/** Whether the user already has an event of `type` for this pattern (and language), optionally since a date. */
async function hasPatternEvent(
  userId: string,
  type: ActivityType,
  patternId: string,
  opts: { language?: Language; since?: Date } = {},
): Promise<boolean> {
  const rows = await db
    .select({ id: activityEvents.id })
    .from(activityEvents)
    .where(
      and(
        eq(activityEvents.userId, userId),
        eq(activityEvents.type, type),
        sql`${activityEvents.payload}->>'patternId' = ${patternId}`,
        opts.language ? sql`${activityEvents.payload}->>'language' = ${opts.language}` : undefined,
        opts.since ? gte(activityEvents.createdAt, opts.since) : undefined,
      ),
    )
    .limit(1);
  return rows.length > 0;
}

/**
 * Records a finished drill for `userId`:
 * 1. inserts template_drills,
 * 2. recordReview("template", …, drillRatingToFsrs(rating), …, language),
 * 3. posts `drill_completed` for perfect ratings (at most once per pattern + language per day),
 *    `template_mastered` the first time the card is mature (see features/patterns/mastery.ts),
 *    and `pattern_mastered` the first time both languages are mature.
 */
export async function saveDrill(userId: string, input: SaveDrillInput, now = new Date()): Promise<SaveDrillResult> {
  const [pattern] = await db
    .select({ id: patterns.id, slug: patterns.slug, name: patterns.name })
    .from(patterns)
    .where(eq(patterns.id, input.patternId))
    .limit(1);
  if (!pattern) throw new Error("Pattern not found");

  const { language, rating } = input;
  const durationSeconds = Math.max(0, Math.min(Math.round(input.durationSeconds), MAX_DRILL_SECONDS));

  const [drill] = await db
    .insert(templateDrills)
    .values({ userId, patternId: pattern.id, language, code: input.code, rating, durationSeconds, createdAt: now })
    .returning({ id: templateDrills.id });

  const { item } = await recordReview(
    userId,
    "template",
    pattern.id,
    drillRatingToFsrs(rating),
    durationSeconds * 1000,
    language,
    now,
  );

  const posted = { drillCompleted: false, templateMastered: false, patternMastered: false };

  if (rating === "perfect") {
    const since = startOfDay(now, safeTimeZone(input.timeZone));
    if (!(await hasPatternEvent(userId, "drill_completed", pattern.id, { language, since }))) {
      await recordActivity(userId, "drill_completed", {
        drillId: drill.id,
        patternId: pattern.id,
        slug: pattern.slug,
        name: pattern.name,
        language,
        rating,
        durationSeconds,
      });
      posted.drillCompleted = true;
    }
  }

  if (isMature(item) && !(await hasPatternEvent(userId, "template_mastered", pattern.id, { language }))) {
    await recordActivity(userId, "template_mastered", {
      patternId: pattern.id,
      slug: pattern.slug,
      name: pattern.name,
      language,
    });
    posted.templateMastered = true;

    const other: Language = language === "cpp" ? "python" : "cpp";
    const otherItem = await getReviewItem(userId, "template", pattern.id, other);
    if (isMature(otherItem) && !(await hasPatternEvent(userId, "pattern_mastered", pattern.id))) {
      await recordActivity(userId, "pattern_mastered", { patternId: pattern.id, slug: pattern.slug, name: pattern.name });
      posted.patternMastered = true;
    }
  }

  return { drillId: drill.id, slug: pattern.slug, mastery: masteryLevel(item), due: item.due, posted };
}
