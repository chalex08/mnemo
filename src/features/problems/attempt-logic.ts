/**
 * Pure decision logic for the problem attempt flow. Client- and server-safe (no DB imports).
 */
import type { Language } from "@/lib/language";
import type { AttemptOutcome, ChallengeStatus, StudySessionKind } from "@/types";

/** Max length of the one-line key insight. */
export const KEY_INSIGHT_MAX = 200;
/** Max length of free-form notes. */
export const NOTES_MAX = 2000;
/** Max length of saved code. */
export const CODE_MAX = 50_000;
/** Attempts longer than this are clamped (mirrors the 4h study-session cap). */
export const MAX_DURATION_SECONDS = 4 * 60 * 60;
/** Default countdown when the user has no setting. */
export const DEFAULT_TIMER_MINUTES = 15;

export const ATTEMPT_OUTCOMES = [
  "solved_clean",
  "solved_hints",
  "read_solution",
  "failed",
] as const satisfies readonly AttemptOutcome[];

export const OUTCOME_LABELS: Record<AttemptOutcome, string> = {
  solved_clean: "Solved clean",
  solved_hints: "Solved with hints",
  read_solution: "Read solution",
  failed: "Failed",
};

export const OUTCOME_DESCRIPTIONS: Record<AttemptOutcome, string> = {
  solved_clean: "Got it on my own.",
  solved_hints: "Needed a nudge or a hint.",
  read_solution: "Read the solution, then recall it.",
  failed: "Didn't get there — recall the solution.",
};

/** solved_clean / solved_hints count as a solve. */
export function isSolvedOutcome(outcome: AttemptOutcome): boolean {
  return outcome === "solved_clean" || outcome === "solved_hints";
}

/** read_solution / failed require the "recall now" step (rewrite the solution from memory). */
export function needsRecall(outcome: AttemptOutcome): boolean {
  return !isSolvedOutcome(outcome);
}

export function otherLanguage(language: Language): Language {
  return language === "cpp" ? "python" : "cpp";
}

/** A review item is due when its `due` is at or before `now`. Missing item → not due. */
export function isItemDue(item: { due: Date } | null | undefined, now: Date = new Date()): boolean {
  return !!item && item.due.getTime() <= now.getTime();
}

/**
 * Study-session kind for a new attempt: a due redo (item due AND attempted before in this
 * language) counts as "review"; anything else is "new_problem".
 */
export function sessionKindFor(opts: { itemDue: boolean; attemptedBeforeInLanguage: boolean }): Extract<
  StudySessionKind,
  "review" | "new_problem"
> {
  return opts.itemDue && opts.attemptedBeforeInLanguage ? "review" : "new_problem";
}

/**
 * Which feed event (if any) to post after saving an attempt.
 * - a solve with no earlier solve in this language → problem_solved
 * - otherwise, if there were earlier attempts in this language → problem_redo
 * - a first-ever unsuccessful attempt → nothing
 */
export function activityTypeFor(opts: {
  outcome: AttemptOutcome;
  /** Outcomes of my earlier (non-mock) attempts in the same language. */
  priorOutcomesInLanguage: readonly AttemptOutcome[];
}): "problem_solved" | "problem_redo" | null {
  const solvedBefore = opts.priorOutcomesInLanguage.some(isSolvedOutcome);
  if (isSolvedOutcome(opts.outcome) && !solvedBefore) return "problem_solved";
  if (opts.priorOutcomesInLanguage.length > 0) return "problem_redo";
  return null;
}

/**
 * Whether an incoming challenge is completed by this attempt: it must still be open
 * (pending/accepted), allow the attempt's language (null = either) and the attempt must be a solve.
 */
export function shouldCompleteChallenge(
  challenge: { status: ChallengeStatus; language: Language | null },
  attempt: { language: Language; outcome: AttemptOutcome },
): boolean {
  if (challenge.status !== "pending" && challenge.status !== "accepted") return false;
  if (challenge.language !== null && challenge.language !== attempt.language) return false;
  return isSolvedOutcome(attempt.outcome);
}

/**
 * If I've solved the problem in exactly one language, the other language (to offer
 * "Solve in <other>"); otherwise null.
 */
export function suggestedOtherLanguage(solved: Record<Language, boolean>): Language | null {
  if (solved.cpp && !solved.python) return "python";
  if (solved.python && !solved.cpp) return "cpp";
  return null;
}

/** Clamp a client-reported duration to [0, 4h] whole seconds. */
export function clampDurationSeconds(seconds: number): number {
  if (!Number.isFinite(seconds)) return 0;
  return Math.min(MAX_DURATION_SECONDS, Math.max(0, Math.round(seconds)));
}
