/**
 * Pure mistake aggregation (client- and server-safe; no DB imports).
 *
 * `getMistakeStats()` (stats.ts) feeds this pre-grouped rows from SQL; tests feed it directly.
 * Time handling is UTC throughout:
 * - "last 30 days" = the current UTC day plus the 29 before it (calendar days, not a rolling 720h);
 * - weeks start on Monday 00:00 UTC; `weekly` covers the current week and the 11 before it.
 */
import type { Language } from "@/lib/language";
import type { MistakeCategory } from "@/types";
import { MISTAKE_CATEGORIES, MISTAKE_CATEGORY_LABELS } from "./categories";

export const RECENT_WINDOW_DAYS = 30;
export const WEEKS_SHOWN = 12;
export const TOP_FAILURE_MODES = 3;

const DAY_MS = 24 * 60 * 60 * 1000;

/** One input row: `count` mistakes sharing these attributes (defaults to 1, i.e. a raw row). */
export type MistakeStatRow = {
  category: MistakeCategory;
  language: Language | null;
  patternId: string | null;
  patternSlug: string | null;
  patternName: string | null;
  createdAt: Date;
  count?: number;
};

export type LanguageSplit = { cpp: number; python: number; unspecified: number };

export type CategoryStat = LanguageSplit & {
  category: MistakeCategory;
  /** Generic label ("Language syntax"); render per-language labels with `mistakeCategoryLabel`. */
  label: string;
  total: number;
};

export type PatternStat = LanguageSplit & {
  patternId: string;
  slug: string;
  name: string;
  total: number;
};

export type WeeklyStat = LanguageSplit & {
  /** ISO date (YYYY-MM-DD) of the week's Monday, UTC. */
  weekStart: string;
  byCategory: Record<MistakeCategory, number>;
  /** Keyed by pattern id; mistakes without a pattern are not included here. */
  byPattern: Record<string, number>;
  total: number;
};

export type MistakeStats = {
  total: number;
  last30Days: number;
  /** All time, every category present (zeros included), sorted by total desc then category order. */
  byCategory: CategoryStat[];
  /** All time, only patterns with ≥1 mistake, sorted by total desc then name. */
  byPattern: PatternStat[];
  /** Last 30 days, categories with ≥1 mistake, top 3 by count (ties: category order). */
  topFailureModes: CategoryStat[];
  /** Oldest first, exactly `WEEKS_SHOWN` entries. */
  weekly: WeeklyStat[];
};

/** Start (00:00 UTC) of the UTC day containing `date`. */
export function startOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

/** Monday 00:00 UTC of the ISO week containing `date`. */
export function startOfUtcWeek(date: Date): Date {
  const day = startOfUtcDay(date);
  const offset = (day.getUTCDay() + 6) % 7; // Mon=0 … Sun=6
  return new Date(day.getTime() - offset * DAY_MS);
}

export function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** First instant counted as "recent" (start of the UTC day 29 days before `now`). */
export function recentWindowStart(now: Date): Date {
  return new Date(startOfUtcDay(now).getTime() - (RECENT_WINDOW_DAYS - 1) * DAY_MS);
}

/** Monday of the oldest week in the weekly series. */
export function weeklyWindowStart(now: Date): Date {
  return new Date(startOfUtcWeek(now).getTime() - (WEEKS_SHOWN - 1) * 7 * DAY_MS);
}

function emptySplit(): LanguageSplit {
  return { cpp: 0, python: 0, unspecified: 0 };
}

function addLanguage(target: LanguageSplit, language: Language | null, n: number) {
  if (language === "cpp") target.cpp += n;
  else if (language === "python") target.python += n;
  else target.unspecified += n;
}

function emptyCategoryCounts(): Record<MistakeCategory, number> {
  return Object.fromEntries(MISTAKE_CATEGORIES.map((c) => [c, 0])) as Record<MistakeCategory, number>;
}

const CATEGORY_ORDER = new Map<MistakeCategory, number>(MISTAKE_CATEGORIES.map((c, i) => [c, i]));

function byTotalThenCategory(a: CategoryStat, b: CategoryStat) {
  return b.total - a.total || CATEGORY_ORDER.get(a.category)! - CATEGORY_ORDER.get(b.category)!;
}

function newCategoryStat(category: MistakeCategory): CategoryStat {
  return { category, label: MISTAKE_CATEGORY_LABELS[category], total: 0, ...emptySplit() };
}

/** Aggregates mistake rows into dashboard/chart stats relative to `now`. Rows in the future are counted in totals only. */
export function aggregateMistakes(rows: readonly MistakeStatRow[], now: Date = new Date()): MistakeStats {
  const recentStart = recentWindowStart(now).getTime();
  const weeksStart = weeklyWindowStart(now);

  const categories = new Map<MistakeCategory, CategoryStat>(
    MISTAKE_CATEGORIES.map((c) => [c, newCategoryStat(c)]),
  );
  const recentCategories = new Map<MistakeCategory, CategoryStat>(
    MISTAKE_CATEGORIES.map((c) => [c, newCategoryStat(c)]),
  );
  const patterns = new Map<string, PatternStat>();

  const weekly: WeeklyStat[] = Array.from({ length: WEEKS_SHOWN }, (_, i) => ({
    weekStart: toIsoDate(new Date(weeksStart.getTime() + i * 7 * DAY_MS)),
    byCategory: emptyCategoryCounts(),
    byPattern: {},
    total: 0,
    ...emptySplit(),
  }));

  let total = 0;
  let last30Days = 0;

  for (const row of rows) {
    const n = row.count ?? 1;
    if (n <= 0) continue;
    total += n;

    const cat = categories.get(row.category);
    if (!cat) continue; // unknown enum value — ignore defensively
    cat.total += n;
    addLanguage(cat, row.language, n);

    if (row.patternId) {
      let p = patterns.get(row.patternId);
      if (!p) {
        p = {
          patternId: row.patternId,
          slug: row.patternSlug ?? "",
          name: row.patternName ?? "Unknown pattern",
          total: 0,
          ...emptySplit(),
        };
        patterns.set(row.patternId, p);
      }
      p.total += n;
      addLanguage(p, row.language, n);
    }

    const t = row.createdAt.getTime();
    if (t > now.getTime()) continue;

    if (t >= recentStart) {
      last30Days += n;
      const rc = recentCategories.get(row.category)!;
      rc.total += n;
      addLanguage(rc, row.language, n);
    }

    const weekIndex = Math.floor((startOfUtcWeek(row.createdAt).getTime() - weeksStart.getTime()) / (7 * DAY_MS));
    if (weekIndex >= 0 && weekIndex < WEEKS_SHOWN) {
      const w = weekly[weekIndex];
      w.total += n;
      addLanguage(w, row.language, n);
      w.byCategory[row.category] += n;
      if (row.patternId) w.byPattern[row.patternId] = (w.byPattern[row.patternId] ?? 0) + n;
    }
  }

  return {
    total,
    last30Days,
    byCategory: [...categories.values()].sort(byTotalThenCategory),
    byPattern: [...patterns.values()].sort(
      (a, b) => b.total - a.total || a.name.localeCompare(b.name) || a.patternId.localeCompare(b.patternId),
    ),
    topFailureModes: [...recentCategories.values()]
      .filter((c) => c.total > 0)
      .sort(byTotalThenCategory)
      .slice(0, TOP_FAILURE_MODES),
    weekly,
  };
}
