/**
 * Dashboard data shapes (feature 9). Type-only and client-safe.
 * Produced by src/features/dashboard/queries.ts and mastery.ts, rendered by the /dashboard page.
 */
import type { Language, MistakeCategory } from "@/types";

// Pattern mastery shapes are shared app-wide; the formula lives in @/lib/mastery/core.
export type {
  MasteryByView,
  MasteryComponents,
  MasteryLevel,
  MasteryView,
  PatternMastery,
} from "@/lib/mastery/core";

export type WeekHours = {
  /** Local date (YYYY-MM-DD) of the week's Monday. */
  weekStart: string;
  hours: number;
};

export type StudyTime = {
  hoursThisWeek: number;
  weeklyTarget: number;
  /** Oldest first, 12 entries, the last one being the current week. */
  last12Weeks: WeekHours[];
};

export type Streak = {
  /** Consecutive active days ending today (or yesterday, if today has no activity yet). */
  current: number;
  longest: number;
  activeToday: boolean;
};

export type ForecastDay = {
  /** Local date YYYY-MM-DD. The first entry is today and includes overdue items. */
  date: string;
  count: number;
};

export type LanguageStats = {
  language: Language;
  problemsSolved: number;
  templatesMastered: number;
  /** null when there are no solved attempts. */
  avgSolveSeconds: number | null;
};

/** Proposed signature for src/features/mistakes/stats.ts (see CHANGE_REQUESTS.md). */
export type MistakeStats = {
  total: number;
  /** Mistakes logged in the last 30 days. */
  last30Days: number;
  byCategory: Record<MistakeCategory, number>;
  topPatterns: { patternId: string; slug: string; name: string; count: number }[];
};
