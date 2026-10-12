/**
 * Custom ("my own") templates: pure helpers, client- and server-safe.
 *
 * A user may replace the reference template of a pattern, per language, with their own. Every
 * template feature (pattern page, drills, translate drills) then uses the EFFECTIVE template:
 * the user's own when they have one for that language, otherwise the reference.
 */
import { byLanguage, type Language } from "@/lib/language";

/** Max length of a custom template (same limit as a drill submission). */
export const USER_TEMPLATE_MAX = 20_000;

/** The user's own templates for one pattern, by language (absent = uses the reference). */
export type CustomTemplates = Partial<Record<Language, string>>;

/** The template the user practises in each language: their own if set, else the reference. */
export function effectiveTemplates(reference: Record<Language, string>, custom: CustomTemplates): Record<Language, string> {
  return byLanguage((l) => custom[l] ?? reference[l]);
}

/** Which languages use the user's own template. */
export function customFlags(custom: CustomTemplates): Record<Language, boolean> {
  return byLanguage((l) => custom[l] !== undefined);
}
