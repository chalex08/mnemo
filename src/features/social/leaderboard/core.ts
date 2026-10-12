/**
 * Pure, client-safe leaderboard helpers: metric options, URL param parsing and ranking.
 */
import { LANGUAGE_IDS, LANGUAGES, type Language } from "@/lib/language";

export const METRICS = ["hours", "solved", "streak", "patterns", "sprint"] as const;
export type LeaderboardMetric = (typeof METRICS)[number];

export type LeaderboardPeriod = "week" | "all" | "current" | "longest";
export type LeaderboardLanguage = "all" | "combined" | Language;

export type MetricConfig = {
  label: string;
  description: string;
  /** Supported periods (first = default), or null when the metric has no period toggle. */
  periods: readonly LeaderboardPeriod[] | null;
  defaultPeriod: LeaderboardPeriod | null;
  /** Supported language filters, or null when the metric has no language filter. */
  languages: readonly LeaderboardLanguage[] | null;
  defaultLanguage: LeaderboardLanguage | null;
};

export const METRIC_CONFIG: Record<LeaderboardMetric, MetricConfig> = {
  hours: {
    label: "Hours",
    description: "Time spent studying",
    periods: ["week", "all"],
    defaultPeriod: "week",
    languages: null,
    defaultLanguage: null,
  },
  solved: {
    label: "Solved",
    description: "Distinct problems solved",
    periods: ["week", "all"],
    defaultPeriod: "week",
    languages: ["all", ...LANGUAGE_IDS],
    defaultLanguage: "all",
  },
  streak: {
    label: "Streak",
    description: "Consecutive days of practice",
    periods: ["current", "longest"],
    defaultPeriod: "current",
    languages: null,
    defaultLanguage: null,
  },
  patterns: {
    label: "Patterns",
    description: "Patterns mastered",
    periods: null,
    defaultPeriod: null,
    languages: ["combined", ...LANGUAGE_IDS],
    defaultLanguage: "combined",
  },
  sprint: {
    label: "Best sprint",
    description: "Best accuracy in one recognition sprint of 10+ items (ties: the longer sprint)",
    periods: ["week", "all"],
    defaultPeriod: "all",
    languages: null,
    defaultLanguage: null,
  },
};

export const PERIOD_LABELS: Record<LeaderboardPeriod, string> = {
  week: "This week",
  all: "All time",
  current: "Current",
  longest: "Best ever",
};

export const LANGUAGE_FILTER_LABELS: Record<LeaderboardLanguage, string> = {
  all: "All",
  combined: "Combined",
  cpp: LANGUAGES.cpp.displayName,
  python: LANGUAGES.python.displayName,
  python2: LANGUAGES.python2.displayName,
};

export type LeaderboardState = {
  metric: LeaderboardMetric;
  /** null when the metric has no period. */
  period: LeaderboardPeriod | null;
  /** null when the metric has no language filter. */
  language: LeaderboardLanguage | null;
};

type RawParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function isMetric(value: unknown): value is LeaderboardMetric {
  return typeof value === "string" && (METRICS as readonly string[]).includes(value);
}

/**
 * Normalises `{ metric, period, lang }` search params. Unknown or unsupported values fall back to
 * the metric's defaults; options a metric doesn't support become null.
 */
export function normalizeLeaderboardState(input: {
  metric?: unknown;
  period?: unknown;
  language?: unknown;
}): LeaderboardState {
  const metric = isMetric(input.metric) ? input.metric : "hours";
  const config = METRIC_CONFIG[metric];
  const period =
    config.periods && config.periods.includes(input.period as LeaderboardPeriod)
      ? (input.period as LeaderboardPeriod)
      : config.defaultPeriod;
  const language =
    config.languages && config.languages.includes(input.language as LeaderboardLanguage)
      ? (input.language as LeaderboardLanguage)
      : config.defaultLanguage;
  return { metric, period, language };
}

export function parseLeaderboardParams(params: RawParams): LeaderboardState {
  return normalizeLeaderboardState({
    metric: first(params.metric),
    period: first(params.period),
    language: first(params.lang),
  });
}

/**
 * `/leaderboard?metric=…&period=…&lang=…` for a state. Pass a partial override to switch e.g. the
 * metric: options the new metric doesn't support are dropped, and the current period /
 * language are kept where they're still valid.
 */
export function leaderboardHref(state: Partial<LeaderboardState> & { metric: LeaderboardMetric }): string {
  const s = normalizeLeaderboardState(state);
  const qs = new URLSearchParams({ metric: s.metric });
  if (s.period) qs.set("period", s.period);
  if (s.language) qs.set("lang", s.language);
  return `/leaderboard?${qs.toString()}`;
}

// ---------------------------------------------------------------------------
// Ranking
// ---------------------------------------------------------------------------

export type RankInput = {
  userId: string;
  displayName: string;
  /** Higher is better. */
  value: number;
  /** Secondary key where lower is better (e.g. minus sprint length); null/undefined sorts last. */
  tiebreak?: number | null;
};

const tiebreakOf = (r: RankInput) => (r.tiebreak == null ? Number.POSITIVE_INFINITY : r.tiebreak);

/**
 * Sorts by value desc (then tiebreak asc, then display name) and assigns competition ranks:
 * rows equal on value and tiebreak share a rank (1, 1, 3).
 */
export function rankRows<T extends RankInput>(rows: readonly T[]): (T & { rank: number })[] {
  const sorted = [...rows].sort(
    (a, b) =>
      b.value - a.value ||
      tiebreakOf(a) - tiebreakOf(b) ||
      a.displayName.localeCompare(b.displayName, undefined, { sensitivity: "base" }) ||
      a.userId.localeCompare(b.userId),
  );
  let rank = 0;
  return sorted.map((row, i) => {
    const prev = sorted[i - 1];
    if (!prev || prev.value !== row.value || tiebreakOf(prev) !== tiebreakOf(row)) rank = i + 1;
    return { ...row, rank };
  });
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

export const RANK_MEDALS: Record<number, string> = { 1: "🥇", 2: "🥈", 3: "🥉" };
