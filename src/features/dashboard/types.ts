/**
 * Dashboard data shapes (feature 9). Type-only and client-safe.
 * Produced by src/features/dashboard/queries.ts and mastery.ts, rendered by the /dashboard page.
 */
import type { Language, MistakeCategory } from "@/types";

/** Mastery view: one language, or both combined. */
export type MasteryView = Language | "combined";

/** Heatmap bucket: 0 = not started, 1 = <25, 2 = 25–49, 3 = 50–79, 4 = mastered (>= 80). */
export type MasteryLevel = 0 | 1 | 2 | 3 | 4;

/** Each component is in [0, 1]; see mastery-core.ts for the formula. */
export type MasteryComponents = {
  template: number;
  problems: number;
  recognition: number;
};

export type PatternMastery = {
  patternId: string;
  slug: string;
  name: string;
  category: string;
  orderIndex: number;
  /** 0–100 (integer). */
  score: number;
  level: MasteryLevel;
  mastered: boolean;
  components: MasteryComponents;
  /** True if the user has any template review, attempt or recognition attempt for this pattern. */
  started: boolean;
};

export type MasteryByView = Record<MasteryView, PatternMastery[]>;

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
