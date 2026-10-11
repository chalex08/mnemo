/**
 * Pure, server- and client-safe formatting helpers for the dashboard UI.
 */
import type { MasteryLevel, MasteryView } from "@/features/dashboard/types";
import { LANGUAGES, isLanguage } from "@/lib/language";
import type { MistakeCategory } from "@/types";

const CATEGORY_LABELS: Partial<Record<MistakeCategory, string>> = {
  brute_force_tle: "Brute force / TLE",
};

/** `off_by_one` -> "Off by one"; `brute_force_tle` -> "Brute force / TLE". */
export function humaniseCategory(category: string): string {
  const override = CATEGORY_LABELS[category as MistakeCategory];
  if (override) return override;
  const words = category.replace(/[_-]+/g, " ").trim().toLowerCase();
  return words ? words[0].toUpperCase() + words.slice(1) : "";
}

/** Parse a YYYY-MM-DD local date as a calendar date (rendered in UTC so it never shifts a day). */
function parseLocalDate(date: string): Date {
  return new Date(`${date}T00:00:00Z`);
}

const SHORT_DATE = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const LONG_DATE = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

/** "2026-09-01" -> "Sep 1". */
export function formatWeekLabel(weekStart: string): string {
  return SHORT_DATE.format(parseLocalDate(weekStart));
}

/** "2026-10-13" -> "Tue, Oct 13". */
export function formatLongDate(date: string): string {
  return LONG_DATE.format(parseLocalDate(date));
}

/** Short axis label for a forecast day: "Today" for the first entry, else "Oct 13". */
export function formatForecastLabel(date: string, index: number): string {
  return index === 0 ? "Today" : SHORT_DATE.format(parseLocalDate(date));
}

/** Hours with at most one decimal, no trailing ".0": 3.5 -> "3.5", 7 -> "7", 0.04 -> "0". */
export function formatHours(hours: number): string {
  if (!Number.isFinite(hours) || hours <= 0) return "0";
  const rounded = Math.round(hours * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

/** 0.734 -> "73%". Clamped to 0–100. */
export function formatPercent(fraction: number): string {
  const pct = Math.round(Math.min(1, Math.max(0, fraction || 0)) * 100);
  return `${pct}%`;
}

/** Native tooltip text for a heatmap tile. */
export function masteryTooltip(components: { template: number; problems: number; recognition: number }): string {
  return `Template ${formatPercent(components.template)} · Problems ${formatPercent(
    components.problems,
  )} · Recognition ${formatPercent(components.recognition)}`;
}

/**
 * Tile colours for a mastery level: a single-hue sequential scale on the primary token.
 * Level 0 is muted; text stays readable in both themes.
 */
export function levelClass(level: MasteryLevel): string {
  switch (level) {
    case 1:
      return "bg-primary/15 text-foreground ring-primary/20";
    case 2:
      return "bg-primary/35 text-foreground ring-primary/30";
    case 3:
      return "bg-primary/60 text-foreground dark:text-primary-foreground ring-primary/40";
    case 4:
      return "bg-primary/90 text-primary-foreground ring-primary";
    default:
      return "bg-muted text-muted-foreground ring-border";
  }
}

export const LEVEL_LABELS: Record<MasteryLevel, string> = {
  0: "Not started",
  1: "< 25",
  2: "25–49",
  3: "50–79",
  4: "Mastered",
};

export function isMasteryView(value: unknown): value is MasteryView {
  return value === "combined" || isLanguage(value);
}

export function viewLabel(view: MasteryView): string {
  return view === "combined" ? "Combined" : LANGUAGES[view].displayName;
}

/** Ratio in [0, 1], safe for a zero denominator. */
export function ratio(value: number, max: number): number {
  if (!(max > 0) || !Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value / max));
}
