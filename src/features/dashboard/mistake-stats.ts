/**
 * TODO(Stage 2): the Problems & mistakes session owns src/features/mistakes/stats.ts. It doesn't exist
 * yet, so this is a local implementation of the proposed signature (see CHANGE_REQUESTS.md). Once it
 * lands, replace this file's body with `export { getMistakeStats } from "@/features/mistakes/stats";`.
 */
import "server-only";
import { and, desc, eq, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { mistakeCategoryEnum, mistakes, patterns } from "@/db/schema";
import type { Language, MistakeCategory } from "@/types";
import type { MistakeStats } from "./types";

const TOP_PATTERNS = 3;
const RECENT_DAYS = 30;

/**
 * Mistake totals for `userId`. With `language`, counts mistakes in that language plus
 * language-neutral ones (language is null).
 */
export async function getMistakeStats(
  userId: string,
  opts: { language?: Language; now?: Date } = {},
): Promise<MistakeStats> {
  const now = opts.now ?? new Date();
  const since = new Date(now.getTime() - RECENT_DAYS * 86_400_000);
  const where = and(
    eq(mistakes.userId, userId),
    opts.language ? or(eq(mistakes.language, opts.language), isNull(mistakes.language)) : undefined,
  );

  const [byCategoryRows, topRows] = await Promise.all([
    db
      .select({
        category: mistakes.category,
        total: sql<number>`count(*)::int`,
        recent: sql<number>`(count(*) filter (where ${mistakes.createdAt} >= ${since.toISOString()}::timestamptz))::int`,
      })
      .from(mistakes)
      .where(where)
      .groupBy(mistakes.category),
    db
      .select({
        patternId: patterns.id,
        slug: patterns.slug,
        name: patterns.name,
        count: sql<number>`count(*)::int`,
      })
      .from(mistakes)
      .innerJoin(patterns, eq(patterns.id, mistakes.patternId))
      .where(where)
      .groupBy(patterns.id, patterns.slug, patterns.name)
      .orderBy(desc(sql`count(*)`), patterns.slug)
      .limit(TOP_PATTERNS),
  ]);

  const byCategory = Object.fromEntries(mistakeCategoryEnum.enumValues.map((c) => [c, 0])) as Record<
    MistakeCategory,
    number
  >;
  let total = 0;
  let last30Days = 0;
  for (const r of byCategoryRows) {
    byCategory[r.category] = Number(r.total);
    total += Number(r.total);
    last30Days += Number(r.recent);
  }
  return {
    total,
    last30Days,
    byCategory,
    topPatterns: topRows.map((r) => ({ ...r, count: Number(r.count) })),
  };
}
