/**
 * Which `patterns` columns hold each language's template and pitfalls. Client-safe.
 */
import { byLanguage, type Language } from "@/lib/language";
import type { Pattern } from "@/types";

export const TEMPLATE_FIELD = {
  cpp: "templateCpp",
  python: "templatePython",
  python2: "templatePython2",
} as const satisfies Record<Language, keyof Pattern>;

export const PITFALLS_FIELD = {
  cpp: "pitfallsCpp",
  python: "pitfallsPython",
  python2: "pitfallsPython2",
} as const satisfies Record<Language, keyof Pattern>;

/** The pattern's template in every language. */
export function templatesOf(p: Pick<Pattern, (typeof TEMPLATE_FIELD)[Language]>): Record<Language, string> {
  return byLanguage((l) => p[TEMPLATE_FIELD[l]]);
}

/** The pattern's language-specific pitfalls in every language. */
export function pitfallsOf(p: Pick<Pattern, (typeof PITFALLS_FIELD)[Language]>): Record<Language, string[]> {
  return byLanguage((l) => p[PITFALLS_FIELD[l]]);
}
