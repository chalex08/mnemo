/**
 * The dashboard's mistake panel summary, adapted from the mistakes feature's getMistakeStats
 * (src/features/mistakes/stats.ts, the one implementation). Server-only.
 */
import "server-only";
import { getMistakeStats as getFullMistakeStats, type MistakeStats as FullMistakeStats } from "@/features/mistakes/stats";
import type { MistakeCategory } from "@/types";
import type { MistakeStats } from "./types";

const TOP_PATTERNS = 3;

/** Pure mapping from the mistakes feature's stats to the panel's shape. */
export function toPanelStats(full: FullMistakeStats): MistakeStats {
  return {
    total: full.total,
    last30Days: full.last30Days,
    byCategory: Object.fromEntries(full.byCategory.map((c) => [c.category, c.total])) as Record<MistakeCategory, number>,
    topPatterns: full.byPattern
      .slice(0, TOP_PATTERNS)
      .map((p) => ({ patternId: p.patternId, slug: p.slug, name: p.name, count: p.total })),
  };
}

/** Mistake totals for `userId` (all languages), for the dashboard panel. */
export async function getMistakeStats(userId: string, now: Date = new Date()): Promise<MistakeStats> {
  return toPanelStats(await getFullMistakeStats(userId, now));
}
