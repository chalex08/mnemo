/**
 * Mistake statistics for the /mistakes page and the dashboard.
 *
 *   const stats = await getMistakeStats(user.id);
 *
 * Pass the authenticated user's id only (mistakes are private to their owner).
 */
import "server-only";
import { count, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { mistakes, patterns } from "@/db/schema";
import { aggregateMistakes, type MistakeStatRow, type MistakeStats } from "./stats-core";

export type { CategoryStat, LanguageSplit, MistakeStats, PatternStat, WeeklyStat } from "./stats-core";

/**
 * One grouped query (by category × language × pattern × UTC day), then pure aggregation.
 * Day granularity is exact for the 30-day window and the Monday-based weekly buckets.
 */
export async function getMistakeStats(userId: string, now: Date = new Date()): Promise<MistakeStats> {
  const day = sql<Date>`date_trunc('day', ${mistakes.createdAt} at time zone 'UTC') at time zone 'UTC'`.mapWith(
    (v: Date | string) => (v instanceof Date ? v : new Date(v)),
  );
  const rows = await db
    .select({
      category: mistakes.category,
      language: mistakes.language,
      patternId: mistakes.patternId,
      patternSlug: patterns.slug,
      patternName: patterns.name,
      createdAt: day,
      count: count(),
    })
    .from(mistakes)
    .leftJoin(patterns, eq(patterns.id, mistakes.patternId))
    .where(eq(mistakes.userId, userId))
    .groupBy(mistakes.category, mistakes.language, mistakes.patternId, patterns.slug, patterns.name, day);

  return aggregateMistakes(rows satisfies MistakeStatRow[], now);
}
