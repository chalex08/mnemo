/**
 * Mistake categories and display labels. Client- and server-safe (no DB imports).
 *
 * `language_syntax` is shown per language: "C++ syntax" / "Python 3 syntax" / "Python 2 syntax".
 */
import { LANGUAGES, type Language } from "@/lib/language";
import type { MistakeCategory } from "@/types";

export const MISTAKE_CATEGORIES = [
  "off_by_one",
  "missed_signal",
  "wrong_pattern",
  "brute_force_tle",
  "edge_case",
  "language_syntax",
  "logic_error",
  "other",
] as const satisfies readonly MistakeCategory[];

export const MISTAKE_CATEGORY_LABELS: Record<MistakeCategory, string> = {
  off_by_one: "Off by one",
  missed_signal: "Missed signal",
  wrong_pattern: "Wrong pattern",
  brute_force_tle: "Brute force / TLE",
  edge_case: "Edge case",
  language_syntax: "Language syntax",
  logic_error: "Logic error",
  other: "Other",
};

/** Human label for a category; `language_syntax` becomes e.g. "C++ syntax" / "Python 3 syntax" when the language is known. */
export function mistakeCategoryLabel(category: MistakeCategory, language?: Language | null): string {
  if (category === "language_syntax" && language) return `${LANGUAGES[language].displayName} syntax`;
  return MISTAKE_CATEGORY_LABELS[category];
}
