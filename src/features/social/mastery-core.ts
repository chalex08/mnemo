/**
 * Pattern mastery scoring. Pure and client-safe (the heatmap imports the types).
 *
 * TODO(Stage 2): replace with the patterns session's exported `computeMastery` once it lands
 * on main, keeping this signature for the social pages.
 *
 * Per pattern × language, a score in [0, 1]:
 *   template = min(1, FSRS stability of the template review card / 21 days)   (1 if a template_mastered event exists)
 *   problems = min(1, distinct problems of the pattern solved in that language / min(3, problems in the pattern))
 *   score    = (template + problems) / 2, or just `template` when the pattern has no problems.
 * Mastered when score >= 0.8. Combined = the better language; a pattern_mastered event masters "combined".
 */
import type { Language } from "@/lib/language";

export const MASTERY_THRESHOLD = 0.8;
export const TEMPLATE_STABILITY_DAYS = 21;
export const PROBLEMS_FOR_MASTERY = 3;

export type MasteryView = Language | "combined";

export type PatternMastery = {
  patternId: string;
  slug: string;
  name: string;
  category: string;
  cpp: number;
  python: number;
  combined: number;
  mastered: Record<MasteryView, boolean>;
};

export type MasteryInputs = {
  /** Template card stability per language (absent = no card / never reviewed). */
  templateStability: Partial<Record<Language, number>>;
  /** Distinct problems solved per language. */
  solved: Partial<Record<Language, number>>;
  problemCount: number;
  templateMasteredEvent: Partial<Record<Language, boolean>>;
  patternMasteredEvent: boolean;
};

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
const round2 = (n: number) => Math.round(n * 100) / 100;

export function languageScore(inputs: MasteryInputs, language: Language): number {
  const template = inputs.templateMasteredEvent[language]
    ? 1
    : clamp01((inputs.templateStability[language] ?? 0) / TEMPLATE_STABILITY_DAYS);
  if (inputs.problemCount <= 0) return round2(template);
  const needed = Math.min(PROBLEMS_FOR_MASTERY, inputs.problemCount);
  const problems = clamp01((inputs.solved[language] ?? 0) / needed);
  return round2((template + problems) / 2);
}

export function scorePattern(
  pattern: Pick<PatternMastery, "patternId" | "slug" | "name" | "category">,
  inputs: MasteryInputs,
): PatternMastery {
  const cpp = languageScore(inputs, "cpp");
  const python = languageScore(inputs, "python");
  const combined = Math.max(cpp, python);
  const mastered = {
    cpp: cpp >= MASTERY_THRESHOLD,
    python: python >= MASTERY_THRESHOLD,
    combined: combined >= MASTERY_THRESHOLD || inputs.patternMasteredEvent,
  };
  return { ...pattern, cpp, python, combined: inputs.patternMasteredEvent ? Math.max(combined, MASTERY_THRESHOLD) : combined, mastered };
}

export function masteryScore(m: PatternMastery, view: MasteryView): number {
  return m[view];
}

export function countMastered(list: PatternMastery[], view: MasteryView): number {
  return list.filter((m) => m.mastered[view]).length;
}

/** Patterns `theirs` has mastered (in `view`) that `mine` hasn't. */
export function masteredByThemNotMe(theirs: PatternMastery[], mine: PatternMastery[], view: MasteryView): PatternMastery[] {
  const myMastered = new Set(mine.filter((m) => m.mastered[view]).map((m) => m.patternId));
  return theirs.filter((m) => m.mastered[view] && !myMastered.has(m.patternId));
}
