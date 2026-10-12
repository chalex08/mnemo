/**
 * Pattern mastery: the ONE definition used by /patterns, /dashboard, profiles, the leaderboard and
 * the `pattern_mastered` event. Pure scoring logic, client-safe (no DB access); the loaders live
 * in "@/lib/mastery".
 *
 * ===========================================================================
 * MASTERY FORMULA
 * ===========================================================================
 * For each pattern p and language L there are three components, each in [0, 1]:
 *
 *   Template  T(p, L)
 *     From the user's "template" review item for (p, L).
 *     - no item, or state 0 (new / never reviewed)  -> 0
 *     - a mature card (isTemplateMature: Review state, interval >= 21 days) -> 1
 *     - otherwise min(1, stability / 21)            (FSRS stability in days)
 *     - if state is 3 (relearning) the value is multiplied by 0.5
 *
 *   Problems  P(p, L)
 *     Over the problems linked to p (problem_patterns), take the LATEST attempt in L per problem
 *     (mock or not) and score its outcome:
 *         solved_clean 1, solved_hints 0.6, read_solution 0.2, failed 0
 *     target = min(3, number of problems linked to p)
 *     P = min(1, sum(scores) / target), and P = 0 when target = 0.
 *
 *   Recognition  R(p)   (language-neutral)
 *     Over the user's last 20 recognition attempts on items whose answer pattern is p:
 *         R = correct / max(attempts, 5)
 *     (so at least 5 correct answers are needed for full credit).
 *
 *   Score(p, L) = round(100 * (0.4 T + 0.4 P + 0.2 R))
 *
 *   MASTERED: Score >= 80 (MASTERED_THRESHOLD). For example a mature template plus three clean
 *   solves is exactly 80; recognition practice makes up for hints or a missing solve.
 *
 *   Combined view (no language): the user's better language for that pattern — its score,
 *   components and mastered flag. So "patterns mastered" with no language means "mastered in at
 *   least one language", and a single-language user can master everything.
 *
 *   Level (heatmap bucket): 0 when score == 0, 1 for 1–24, 2 for 25–49, 3 for 50–79, 4 for >= 80.
 *   started = any template item with state != 0, any attempt, or any recognition attempt
 *             relevant to that view (recognition counts for every view).
 * ===========================================================================
 *
 * A single template card's own "mastered" state (the template pill, `template_mastered` events)
 * is isTemplateMature from "@/lib/srs/core"; it is one input to T above.
 */
import { LANGUAGE_IDS, byLanguage, isLanguage } from "@/lib/language";
import { isTemplateMature } from "@/lib/srs/core";
import type { AttemptOutcome, Language } from "@/types";

/** Mastery view: one language, or "combined" (the better language per pattern). */
export type MasteryView = Language | "combined";

/** Heatmap bucket: 0 = not started, 1 = <25, 2 = 25–49, 3 = 50–79, 4 = mastered (>= 80). */
export type MasteryLevel = 0 | 1 | 2 | 3 | 4;

/** Each component is in [0, 1]. */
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

export const MASTERY_VIEWS: readonly MasteryView[] = [...LANGUAGE_IDS, "combined"];

export function isMasteryView(value: unknown): value is MasteryView {
  return isLanguage(value) || value === "combined";
}

export const MASTERY_WEIGHTS = { template: 0.4, problems: 0.4, recognition: 0.2 } as const;
/** FSRS stability (days) at which the template component of a not-yet-mature card reaches 1. */
export const STABILITY_TARGET_DAYS = 21;
/** Multiplier applied to the template component while the card is relearning (state 3). */
export const RELEARNING_FACTOR = 0.5;
export const OUTCOME_SCORES: Record<AttemptOutcome, number> = {
  solved_clean: 1,
  solved_hints: 0.6,
  read_solution: 0.2,
  failed: 0,
};
/** Max number of linked problems needed for full problem credit. */
export const PROBLEM_TARGET = 3;
/** Number of most recent recognition attempts per pattern that count. */
export const RECOGNITION_WINDOW = 20;
/** Denominator floor: this many correct answers are needed for full recognition credit. */
export const RECOGNITION_MIN_ATTEMPTS = 5;
/** A pattern is mastered (in a view) when its score is at least this. */
export const MASTERED_THRESHOLD = 80;

/** ts-fsrs states as stored in review_items.state. */
const STATE_NEW = 0;
const STATE_RELEARNING = 3;

const LANGS: readonly Language[] = LANGUAGE_IDS;

export type TemplateCardSignal = { state: number; stability: number; scheduledDays: number };

/** T(p, L) from the template review card (or its absence). */
export function templateComponent(card: TemplateCardSignal | null | undefined): number {
  if (!card || card.state === STATE_NEW) return 0;
  if (isTemplateMature(card)) return 1;
  const base = Math.min(1, Math.max(0, card.stability) / STABILITY_TARGET_DAYS);
  return card.state === STATE_RELEARNING ? base * RELEARNING_FACTOR : base;
}

/** P(p, L) from the latest outcome per linked problem and the number of problems linked to p. */
export function problemComponent(latestOutcomes: readonly AttemptOutcome[], linkedProblemCount: number): number {
  const target = Math.min(PROBLEM_TARGET, Math.max(0, linkedProblemCount));
  if (target === 0) return 0;
  const sum = latestOutcomes.reduce((acc, o) => acc + (OUTCOME_SCORES[o] ?? 0), 0);
  return Math.min(1, sum / target);
}

/** R(p) from the correct / total tallies of the last RECOGNITION_WINDOW attempts. */
export function recognitionComponent(correct: number, attempts: number): number {
  if (attempts <= 0 || correct <= 0) return 0;
  return Math.min(1, correct / Math.max(attempts, RECOGNITION_MIN_ATTEMPTS));
}

/** Weighted score 0–100 (integer) from components in [0, 1]. */
export function masteryScore(c: MasteryComponents): number {
  return Math.round(
    100 *
      (MASTERY_WEIGHTS.template * c.template +
        MASTERY_WEIGHTS.problems * c.problems +
        MASTERY_WEIGHTS.recognition * c.recognition),
  );
}

/** Heatmap bucket for a 0–100 score. */
export function masteryLevel(score: number): MasteryLevel {
  if (score <= 0) return 0;
  if (score < 25) return 1;
  if (score < 50) return 2;
  if (score < MASTERED_THRESHOLD) return 3;
  return 4;
}

export type MasteryPatternInfo = {
  id: string;
  slug: string;
  name: string;
  category: string;
  orderIndex: number;
};

/** Raw per-user signals (one plain array per DB query). */
export type MasterySignals = {
  patterns: MasteryPatternInfo[];
  /** The user's template review items (refId = pattern id). */
  templateCards: ({ patternId: string; language: Language } & TemplateCardSignal)[];
  /** Latest attempt per (problem, language), one row per pattern the problem is linked to. */
  latestAttempts: { patternId: string; problemId: string; language: Language; outcome: AttemptOutcome }[];
  /** Number of problems linked to each pattern (missing = 0). */
  linkedProblemCounts: { patternId: string; count: number }[];
  /** Tallies over the last RECOGNITION_WINDOW recognition attempts per answer pattern. */
  recognition: { patternId: string; attempts: number; correct: number }[];
};

function comparePatterns(a: { orderIndex: number; slug: string }, b: { orderIndex: number; slug: string }) {
  return a.orderIndex - b.orderIndex || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0);
}

function entry(p: MasteryPatternInfo, components: MasteryComponents, started: boolean): PatternMastery {
  const score = masteryScore(components);
  return {
    patternId: p.id,
    slug: p.slug,
    name: p.name,
    category: p.category,
    orderIndex: p.orderIndex,
    score,
    level: masteryLevel(score),
    mastered: score >= MASTERED_THRESHOLD,
    components,
    started,
  };
}

/** Builds one mastery list per language plus the combined one, each sorted by orderIndex then slug. */
export function buildMastery(signals: MasterySignals): MasteryByView {
  const key = (patternId: string, language: Language) => `${patternId}:${language}`;

  const cards = new Map<string, TemplateCardSignal>();
  for (const c of signals.templateCards) cards.set(key(c.patternId, c.language), c);

  const outcomes = new Map<string, AttemptOutcome[]>();
  const seenAttempt = new Set<string>();
  for (const a of signals.latestAttempts) {
    // Defensive de-dupe: one latest attempt per (pattern, problem, language).
    const dedupe = `${a.patternId}:${a.problemId}:${a.language}`;
    if (seenAttempt.has(dedupe)) continue;
    seenAttempt.add(dedupe);
    const k = key(a.patternId, a.language);
    const list = outcomes.get(k);
    if (list) list.push(a.outcome);
    else outcomes.set(k, [a.outcome]);
  }

  const linked = new Map(signals.linkedProblemCounts.map((l) => [l.patternId, Number(l.count)]));
  const recog = new Map(signals.recognition.map((r) => [r.patternId, r]));

  const result: MasteryByView = { ...byLanguage((): PatternMastery[] => []), combined: [] };
  for (const p of [...signals.patterns].sort(comparePatterns)) {
    const r = recog.get(p.id);
    const recognition = recognitionComponent(r?.correct ?? 0, r?.attempts ?? 0);
    const recognitionStarted = (r?.attempts ?? 0) > 0;
    const linkedCount = linked.get(p.id) ?? 0;

    const perLang = LANGS.map((lang) => {
      const card = cards.get(key(p.id, lang));
      const langOutcomes = outcomes.get(key(p.id, lang)) ?? [];
      const components: MasteryComponents = {
        template: templateComponent(card),
        problems: problemComponent(langOutcomes, linkedCount),
        recognition,
      };
      const ownStarted = (card !== undefined && card.state !== STATE_NEW) || langOutcomes.length > 0;
      return entry(p, components, ownStarted || recognitionStarted);
    });

    perLang.forEach((m, i) => result[LANGS[i]].push(m));
    // Combined = the best language (ties go to the earlier one in LANGUAGE_IDS, so the result is deterministic).
    const best = perLang.reduce((a, b) => (b.score > a.score ? b : a));
    result.combined.push({ ...best, started: perLang.some((m) => m.started) });
  }
  return result;
}

/** Number of mastered patterns in a list (one view). */
export function countMastered(list: readonly PatternMastery[]): number {
  return list.reduce((n, p) => n + (p.mastered ? 1 : 0), 0);
}

/** The `n` weakest non-mastered patterns: lowest score first, ties by orderIndex then slug. */
export function weakestPatterns(list: PatternMastery[], n = 5): PatternMastery[] {
  return list
    .filter((p) => !p.mastered)
    .sort((a, b) => a.score - b.score || comparePatterns(a, b))
    .slice(0, Math.max(0, n));
}
