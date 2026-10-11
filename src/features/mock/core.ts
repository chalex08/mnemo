/**
 * Pure mock-assessment logic (no DB, no React): configuration options, problem selection,
 * scoring and duration helpers. Safe to import from client and server code.
 */
import { z } from "zod";

import { LANGUAGE_IDS, type Language } from "@/lib/language";
import type { AttemptOutcome, Difficulty, MockResult } from "@/types";

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

export const PROBLEM_COUNT_OPTIONS = [2, 3] as const;
export const TIME_LIMIT_OPTIONS = [45, 60, 75, 90, 120] as const;
export const DEFAULT_TIME_LIMIT_MINUTES = 75;
export const DEFAULT_PROBLEM_COUNT = 2;

export const DIFFICULTY_MIX_IDS = ["any", "easy_medium", "medium", "medium_hard"] as const;
export type DifficultyMix = (typeof DIFFICULTY_MIX_IDS)[number];

export const DIFFICULTY_MIX_LABELS: Record<DifficultyMix, string> = {
  any: "Any",
  easy_medium: "Easy + Medium",
  medium: "Medium only",
  medium_hard: "Medium + Hard",
};

export const MOCK_SOURCE_IDS = ["unattempted", "mix"] as const;
export type MockSource = (typeof MOCK_SOURCE_IDS)[number];

export const OUTCOMES = ["solved_clean", "solved_hints", "read_solution", "failed"] as const satisfies readonly AttemptOutcome[];

export const OUTCOME_LABELS: Record<AttemptOutcome, string> = {
  solved_clean: "Solved clean",
  solved_hints: "Solved with hints",
  read_solution: "Read solution",
  failed: "Failed",
};

export const mockConfigSchema = z.strictObject({
  language: z.enum(LANGUAGE_IDS as [Language, ...Language[]]),
  problemCount: z.literal([...PROBLEM_COUNT_OPTIONS]),
  mix: z.enum(DIFFICULTY_MIX_IDS),
  timeLimitMinutes: z.literal([...TIME_LIMIT_OPTIONS]),
  source: z.enum(MOCK_SOURCE_IDS),
});
export type MockConfig = z.infer<typeof mockConfigSchema>;

// ---------------------------------------------------------------------------
// Selection
// ---------------------------------------------------------------------------

const DIFFICULTY_RANK: Record<Difficulty, number> = { easy: 0, medium: 1, hard: 2 };

/**
 * Target difficulty per slot, in the order the problems are presented (easiest first).
 * `null` = any difficulty.
 */
export function slotDifficulties(mix: DifficultyMix, count: number): (Difficulty | null)[] {
  const n = Math.max(0, Math.floor(count));
  const fill = (d: Difficulty | null) => Array.from({ length: n }, () => d);
  switch (mix) {
    case "any":
      return fill(null);
    case "medium":
      return fill("medium");
    case "easy_medium":
      // 1 easy, the rest medium (2 → E,M · 3 → E,M,M)
      return Array.from({ length: n }, (_, i) => (i === 0 ? "easy" : "medium"));
    case "medium_hard":
      // the last one hard, the rest medium (2 → M,H · 3 → M,M,H)
      return Array.from({ length: n }, (_, i) => (i === n - 1 ? "hard" : "medium"));
  }
}

export type SelectionCandidate = { id: string; difficulty: Difficulty };

export type SelectionResult = {
  problemIds: string[];
  /** Per selected problem: the slot's target difficulty and what was actually picked. */
  slots: { target: Difficulty | null; chosen: Difficulty }[];
  /** Requested slots that could not be filled (not enough candidates). */
  shortfall: number;
  /** Slots filled with a different difficulty than requested. */
  substitutions: number;
};

/** Random number in [0, 1). Inject a seeded one in tests. */
export type Rng = () => number;

function shuffled<T>(items: readonly T[], rng: Rng): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Picks `count` distinct problems at random for the difficulty mix. A slot that can't be filled
 * at its target difficulty falls back to the nearest difficulty (ties → the easier one).
 * With fewer candidates than slots, uses what's available (`shortfall` > 0).
 */
export function selectMockProblems(
  candidates: readonly SelectionCandidate[],
  opts: { count: number; mix: DifficultyMix },
  rng: Rng = Math.random,
): SelectionResult {
  const targets = slotDifficulties(opts.mix, opts.count);
  // De-duplicate by id defensively, then shuffle once; picking the first match keeps it random.
  const unique = [...new Map(candidates.map((c) => [c.id, c])).values()];
  const pool = shuffled(unique, rng);
  const slots: SelectionResult["slots"] = [];
  const problemIds: string[] = [];
  let substitutions = 0;

  for (const target of targets) {
    if (pool.length === 0) break;
    let index = 0;
    if (target !== null) {
      let best = Number.POSITIVE_INFINITY;
      pool.forEach((c, i) => {
        const delta = DIFFICULTY_RANK[c.difficulty] - DIFFICULTY_RANK[target];
        // Distance first; on ties prefer the easier fallback (negative delta).
        const score = Math.abs(delta) * 2 + (delta > 0 ? 1 : 0);
        if (score < best) {
          best = score;
          index = i;
        }
      });
    }
    const [picked] = pool.splice(index, 1);
    if (target !== null && picked.difficulty !== target) substitutions += 1;
    slots.push({ target, chosen: picked.difficulty });
    problemIds.push(picked.id);
  }

  return { problemIds, slots, shortfall: targets.length - problemIds.length, substitutions };
}

// ---------------------------------------------------------------------------
// Scoring & time
// ---------------------------------------------------------------------------

export function isSolvedOutcome(outcome: AttemptOutcome | undefined | null): boolean {
  return outcome === "solved_clean" || outcome === "solved_hints";
}

/** solved / total for a mock; total is the number of problems in the mock. */
export function mockScore(problemIds: readonly string[], results: readonly MockResult[]) {
  const ids = new Set(problemIds);
  const solved = results.filter((r) => ids.has(r.problemId) && isSolvedOutcome(r.outcome)).length;
  return { solved, total: problemIds.length };
}

/** Seconds left on the overall clock (never negative). */
export function remainingSeconds(startedAt: Date, timeLimitMinutes: number, now: Date): number {
  const end = startedAt.getTime() + timeLimitMinutes * 60_000;
  return Math.max(0, Math.ceil((end - now.getTime()) / 1000));
}

/** Elapsed mock seconds, capped at the time limit (never negative). */
export function elapsedMockSeconds(startedAt: Date, endedAt: Date, timeLimitMinutes: number): number {
  const elapsed = Math.floor((endedAt.getTime() - startedAt.getTime()) / 1000);
  return Math.max(0, Math.min(elapsed, timeLimitMinutes * 60));
}

/** Actual elapsed minutes for the feed: capped at the limit, rounded, at least 1. */
export function mockDurationMinutes(startedAt: Date, endedAt: Date, timeLimitMinutes: number): number {
  return Math.max(1, Math.round(elapsedMockSeconds(startedAt, endedAt, timeLimitMinutes) / 60));
}

/** Clamps a client-reported per-problem duration to [0, time limit + 10 min grace]. */
export function clampProblemSeconds(seconds: number, timeLimitMinutes: number): number {
  if (!Number.isFinite(seconds)) return 0;
  return Math.max(0, Math.min(Math.round(seconds), (timeLimitMinutes + 10) * 60));
}

/** Returns `results` with the entry for `entry.problemId` replaced/added, ordered like `problemIds`. */
export function upsertResult(
  problemIds: readonly string[],
  results: readonly MockResult[],
  entry: MockResult,
): MockResult[] {
  const byId = new Map(results.map((r) => [r.problemId, r]));
  byId.set(entry.problemId, entry);
  return problemIds.flatMap((id) => {
    const r = byId.get(id);
    return r ? [r] : [];
  });
}

// ---------------------------------------------------------------------------
// Debrief guess (stored in attempts.notes)
// ---------------------------------------------------------------------------

export const GUESS_PREFIX = "Mock guess: ";
export const NOT_SURE = "Not sure";

export function formatGuessNote(patternName: string | null): string {
  return `${GUESS_PREFIX}${patternName ?? NOT_SURE}`;
}

/** The guessed pattern name from attempts.notes, NOT_SURE, or null when no guess was saved. */
export function parseGuessNote(notes: string | null | undefined): string | null {
  if (!notes) return null;
  const line = notes.split("\n").find((l) => l.startsWith(GUESS_PREFIX));
  if (!line) return null;
  const name = line.slice(GUESS_PREFIX.length).trim();
  return name || null;
}

/** True/false when a real pattern was guessed, null for no guess / "Not sure". */
export function guessMatches(guess: string | null, patternNames: readonly string[]): boolean | null {
  if (!guess || guess === NOT_SURE) return null;
  const g = guess.trim().toLowerCase();
  return patternNames.some((n) => n.trim().toLowerCase() === g);
}
