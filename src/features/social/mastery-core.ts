/**
 * Pattern mastery as the social pages show it (heatmap, "compare with me", leaderboard). Pure and
 * client-safe. The scores themselves come from the shared definition in @/lib/mastery (see
 * ./mastery.ts); this file only holds the per-pattern shape and helpers over it.
 */
import type { MasteryView } from "@/lib/mastery/core";

export type { MasteryView };

/** One pattern with its score (0–1) and mastered flag in every view. */
export type PatternMastery = {
  patternId: string;
  slug: string;
  name: string;
  category: string;
  cpp: number;
  python: number;
  python2: number;
  combined: number;
  mastered: Record<MasteryView, boolean>;
};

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
