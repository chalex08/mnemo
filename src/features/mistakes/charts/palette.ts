/**
 * Chart series colours (client- and server-safe).
 *
 * Categorical slots follow the dataviz reference order (blue, orange, aqua, yellow, magenta, green, violet),
 * each with a separately chosen dark-mode step. Validated with the dataviz palette validator against the
 * app's card surfaces (light #ffffff, dark ≈#1c1f26): all adjacent pairs pass CVD ΔE ≥ 8 and the
 * normal-vision floor in both modes. Light-mode aqua/yellow/magenta sit under 3:1 contrast, so every chart
 * ships visible value labels and a table view. Neutral grey is reserved for "Other" / "Unspecified".
 *
 * Colours are fixed per entity (category → slot by `MISTAKE_CATEGORIES` order; language → fixed slot),
 * never by rank, so filtering never repaints a series.
 *
 * Tailwind needs literal class names, hence the explicit strings below.
 */
import type { MistakeCategory } from "@/types";

export type SeriesColor = { swatch: string };

export const SLOT_COLORS = [
  "bg-[#2a78d6] dark:bg-[#3987e5]", // 1 blue
  "bg-[#eb6834] dark:bg-[#d95926]", // 2 orange
  "bg-[#1baf7a] dark:bg-[#199e70]", // 3 aqua
  "bg-[#eda100] dark:bg-[#c98500]", // 4 yellow
  "bg-[#e87ba4] dark:bg-[#d55181]", // 5 magenta
  "bg-[#008300] dark:bg-[#008300]", // 6 green
  "bg-[#6250d6] dark:bg-[#9085e9]", // 7 violet
] as const;

/** Neutral for "Other" / "Unspecified" buckets. */
export const NEUTRAL_COLOR = "bg-[#a3a29b] dark:bg-[#6b6a64]";

/** C++ blue / Python 3 yellow / Python 2 violet match the dots on `LanguageBadge` (sky / amber / violet). */
export const LANGUAGE_COLORS = {
  cpp: SLOT_COLORS[0],
  python: SLOT_COLORS[3],
  python2: SLOT_COLORS[6],
  unspecified: NEUTRAL_COLOR,
} as const;

export const CATEGORY_COLORS: Record<MistakeCategory, string> = {
  off_by_one: SLOT_COLORS[0],
  missed_signal: SLOT_COLORS[1],
  wrong_pattern: SLOT_COLORS[2],
  brute_force_tle: SLOT_COLORS[3],
  edge_case: SLOT_COLORS[4],
  language_syntax: SLOT_COLORS[5],
  logic_error: SLOT_COLORS[6],
  other: NEUTRAL_COLOR,
};
