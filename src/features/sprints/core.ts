/**
 * Pure, client-safe helpers for recognition sprints: the fixed complexity list,
 * free-text complexity normalisation, grading and the FSRS rating rule.
 * No DB access here — see queries.ts / stats.ts / actions.ts for server code.
 */
import type { ReviewRating } from "@/types";

/** Target time complexities offered in a sprint (the only values a user can pick). */
export const COMPLEXITY_OPTIONS = [
  "O(1)",
  "O(log n)",
  "O(n)",
  "O(n log n)",
  "O(n²)",
  "O(2^n)",
  "O(n·m)",
] as const;

export type ComplexityOption = (typeof COMPLEXITY_OPTIONS)[number];

export function isComplexityOption(value: unknown): value is ComplexityOption {
  return typeof value === "string" && (COMPLEXITY_OPTIONS as readonly string[]).includes(value);
}

/** Sprint lengths offered on the start page. */
export const SPRINT_LENGTHS = [10, 20, 30] as const;
export type SprintLength = (typeof SPRINT_LENGTHS)[number];

/** Seconds per item offered on the start page. */
export const SPRINT_TIME_LIMITS = [30, 45, 60, 90] as const;
export type SprintTimeLimit = (typeof SPRINT_TIME_LIMITS)[number];
export const DEFAULT_TIME_LIMIT: SprintTimeLimit = 45;

export type SprintScope = "all" | "patterns" | "weakest";

/** How many patterns "my weakest" draws from (at least; more if needed to fill the sprint). */
export const WEAKEST_PATTERN_COUNT = 3;

/** Inner expression (lower-case, no whitespace, normalised operators) → fixed option. */
const INNER_MAP: Record<string, ComplexityOption> = {
  "1": "O(1)",
  logn: "O(log n)",
  lgn: "O(log n)",
  n: "O(n)",
  nlogn: "O(n log n)",
  lognn: "O(n log n)",
  nlgn: "O(n log n)",
  "n^2": "O(n²)",
  n2: "O(n²)",
  nn: "O(n²)",
  "2^n": "O(2^n)",
  nm: "O(n·m)",
  mn: "O(n·m)",
};

/** Extracts every `O(...)` expression (one level of nested parentheses allowed). */
const BIG_O = /\bO\s*\(((?:[^()]|\([^()]*\))*)\)/gi;

function mapInner(inner: string): ComplexityOption | null {
  const key = inner
    .toLowerCase()
    .replace(/²/g, "^2")
    .replace(/\*\*/g, "^")
    .replace(/\s+/g, "")
    // log(n) / log_2(n) / log2n → logn
    .replace(/log_?2?\(([a-z])\)/g, "log$1")
    .replace(/log_?2([a-z])/g, "log$1")
    // multiplication signs
    .replace(/[*·×⋅.]/g, "");
  return INNER_MAP[key] ?? null;
}

/**
 * Extracts the TIME complexity from free text (e.g. "O(n) time, O(1) space",
 * "Time: O(n log n); Space: O(n)", "O(n^2)") and maps it to {@link COMPLEXITY_OPTIONS}.
 *
 * - Prefers an `O(...)` in a clause mentioning "time"; ignores clauses that only mention "space".
 * - Accepts common spellings: `n^2`, `n2`, `n²`, `nlogn`, `n log(n)`, `n*m`, `m*n`, `m·n`, `2^n`, …
 * - Returns null when there is no time complexity or it isn't one of the fixed options
 *   (e.g. "O(n + m)", "O(k log n)").
 */
export function normalizeComplexity(text: string | null | undefined): ComplexityOption | null {
  if (!text) return null;
  const clauses = text.split(/[,;\n/|]|\band\b/i);
  let unlabeled: string | null = null;
  for (const clause of clauses) {
    const matches = [...clause.matchAll(BIG_O)];
    if (matches.length === 0) continue;
    const mentionsTime = /time/i.test(clause);
    const mentionsSpace = /space|memory/i.test(clause);
    if (mentionsTime) return mapInner(matches[0][1]);
    if (!mentionsSpace && unlabeled === null) unlabeled = matches[0][1];
  }
  return unlabeled === null ? null : mapInner(unlabeled);
}

export type SprintGrade = {
  patternCorrect: boolean;
  /** null when the answer's complexity can't be mapped to the fixed list (not graded). */
  complexityCorrect: boolean | null;
  /** Pattern right AND (complexity right or the answer complexity is unmappable). */
  correct: boolean;
  rating: ReviewRating;
  /** Normalised answer complexity (null if unmappable). */
  answerComplexity: ComplexityOption | null;
};

/**
 * Grades one sprint answer and derives the FSRS rating:
 * wrong pattern or timeout (null pattern) → "again"; pattern right but complexity wrong → "hard";
 * both right → "good"; both right in under a third of the time limit → "easy".
 * When the answer complexity is unmappable, only the pattern is graded.
 */
export function gradeSprintAnswer(input: {
  answerPatternId: string;
  answerComplexityText: string;
  chosenPatternId: string | null;
  chosenComplexity: ComplexityOption | null;
  responseMs: number;
  timeLimitSeconds: number;
}): SprintGrade {
  const answerComplexity = normalizeComplexity(input.answerComplexityText);
  const patternCorrect = input.chosenPatternId !== null && input.chosenPatternId === input.answerPatternId;
  const complexityCorrect = answerComplexity === null ? null : input.chosenComplexity === answerComplexity;
  const correct = patternCorrect && complexityCorrect !== false;
  return {
    patternCorrect,
    complexityCorrect,
    correct,
    answerComplexity,
    rating: sprintRating({ patternCorrect, complexityCorrect, responseMs: input.responseMs, timeLimitSeconds: input.timeLimitSeconds }),
  };
}

/** FSRS rating rule (see {@link gradeSprintAnswer}). */
export function sprintRating(input: {
  patternCorrect: boolean;
  complexityCorrect: boolean | null;
  responseMs: number;
  timeLimitSeconds: number;
}): ReviewRating {
  if (!input.patternCorrect) return "again";
  if (input.complexityCorrect === false) return "hard";
  return input.responseMs < (input.timeLimitSeconds * 1000) / 3 ? "easy" : "good";
}

/** Sprint name posted to the feed. */
export function sprintName(correct: number, total: number): string {
  return `Recognition sprint · ${correct}/${total}`;
}

/** Rounded minutes (min 1) for a sprint spanning `ms`. */
export function sprintMinutes(ms: number): number {
  return Math.max(1, Math.round(Math.max(0, ms) / 60_000));
}

/** Integer percent 0–100 (0 when total is 0). */
export function percent(correct: number, total: number): number {
  return total > 0 ? Math.round((correct / total) * 100) : 0;
}

/**
 * Sprint ranking rule, used wherever sprints are compared ("best sprint" on /sprints, the
 * leaderboard, profiles): only sprints of at least RANKED_SPRINT_MIN_ITEMS answered items count;
 * higher accuracy (correct / total) wins, then the longer sprint, then the earlier one.
 * Sprints are language-neutral.
 */
export const RANKED_SPRINT_MIN_ITEMS = 10;

export type RankableSprint = { correct: number; total: number; at: Date };

/** Negative when `a` ranks above `b` (see RANKED_SPRINT_MIN_ITEMS). */
export function compareSprints(a: RankableSprint, b: RankableSprint): number {
  // Cross-multiply to compare accuracies exactly (no float rounding).
  return b.correct * a.total - a.correct * b.total || b.total - a.total || a.at.getTime() - b.at.getTime();
}

/** "8/10 (80%)" */
export function formatSprintScore(correct: number, total: number): string {
  return `${correct}/${total} (${percent(correct, total)}%)`;
}

/** "12.3s" style formatting for response times. */
export function formatResponseMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return "—";
  return `${(ms / 1000).toFixed(1)}s`;
}

/** Per-pattern result row for one finished sprint. */
export type SprintPatternResult = {
  patternId: string;
  name: string;
  slug: string;
  attempts: number;
  correct: number;
};
