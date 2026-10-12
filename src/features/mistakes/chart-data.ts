/**
 * Shapes `MistakeStats` into chart props (client- and server-safe, pure).
 */
import { LANGUAGE_IDS, LANGUAGES, byLanguage } from "@/lib/language";
import type { MistakeCategory } from "@/types";
import { MISTAKE_CATEGORIES, MISTAKE_CATEGORY_LABELS } from "./categories";
import { CATEGORY_COLORS, LANGUAGE_COLORS, NEUTRAL_COLOR, SLOT_COLORS } from "./charts/palette";
import type { ChartDatum, ChartSeries } from "./charts/types";
import { formatWeekLabel } from "./format";
import { mistakesHref } from "./filters";
import type { LanguageSplit, MistakeStats } from "./stats-core";

export const LANGUAGE_SERIES: ChartSeries[] = [
  ...LANGUAGE_IDS.map((l) => ({ key: l, label: LANGUAGES[l].displayName, color: LANGUAGE_COLORS[l] })),
  { key: "unspecified", label: "Unspecified", color: LANGUAGE_COLORS.unspecified },
];

export const CATEGORY_SERIES: ChartSeries[] = MISTAKE_CATEGORIES.map((c) => ({
  key: c,
  label: MISTAKE_CATEGORY_LABELS[c],
  color: CATEGORY_COLORS[c],
}));

/** Max patterns shown as their own series in the weekly chart; the rest fold into "Other". */
export const WEEKLY_TOP_PATTERNS = 5;
/** Max rows in the per-pattern bar chart. */
export const PATTERN_BARS_LIMIT = 10;

const OTHER_KEY = "__other";

function split(s: LanguageSplit): Record<string, number> {
  return { ...byLanguage((l) => s[l]), unspecified: s.unspecified };
}

export function categoryBars(stats: MistakeStats): ChartDatum[] {
  return stats.byCategory
    .filter((c) => c.total > 0)
    .map((c) => ({
      key: c.category,
      label: c.label,
      href: mistakesHref({ category: c.category }),
      values: split(c),
    }));
}

export function patternBars(stats: MistakeStats, limit = PATTERN_BARS_LIMIT): ChartDatum[] {
  return stats.byPattern.slice(0, limit).map((p) => ({
    key: p.patternId,
    label: p.name,
    href: p.slug ? mistakesHref({ pattern: p.slug }) : undefined,
    values: split(p),
  }));
}

export function weeklyByLanguage(stats: MistakeStats): ChartDatum[] {
  return stats.weekly.map((w) => ({ key: w.weekStart, label: formatWeekLabel(w.weekStart), values: split(w) }));
}

export function weeklyByCategory(stats: MistakeStats): ChartDatum[] {
  return stats.weekly.map((w) => ({
    key: w.weekStart,
    label: formatWeekLabel(w.weekStart),
    values: { ...(w.byCategory as Record<MistakeCategory, number>) },
  }));
}

/**
 * Weekly by pattern: the top patterns within the 12 weeks (ties: name) get their own series;
 * other patterns and mistakes without a pattern fold into "Other / none".
 */
export function weeklyByPattern(
  stats: MistakeStats,
  top = WEEKLY_TOP_PATTERNS,
): { data: ChartDatum[]; series: ChartSeries[] } {
  const totals = new Map<string, number>();
  for (const w of stats.weekly) {
    for (const [id, n] of Object.entries(w.byPattern)) totals.set(id, (totals.get(id) ?? 0) + n);
  }
  const names = new Map(stats.byPattern.map((p) => [p.patternId, p.name]));
  const topIds = [...totals.entries()]
    .sort((a, b) => b[1] - a[1] || (names.get(a[0]) ?? "").localeCompare(names.get(b[0]) ?? ""))
    .slice(0, Math.min(top, SLOT_COLORS.length))
    .map(([id]) => id);

  const series: ChartSeries[] = topIds.map((id, i) => ({
    key: id,
    label: names.get(id) ?? "Unknown pattern",
    color: SLOT_COLORS[i],
  }));
  series.push({ key: OTHER_KEY, label: "Other / none", color: NEUTRAL_COLOR });

  const data = stats.weekly.map((w) => {
    const values: Record<string, number> = {};
    let shown = 0;
    for (const id of topIds) {
      values[id] = w.byPattern[id] ?? 0;
      shown += values[id];
    }
    values[OTHER_KEY] = w.total - shown;
    return { key: w.weekStart, label: formatWeekLabel(w.weekStart), values };
  });
  return { data, series };
}
