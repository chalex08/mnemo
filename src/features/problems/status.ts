/**
 * Per-(problem, language) status derived from the user's attempts and SRS state.
 * Pure and client-safe — shared by the problem list and the problem detail page.
 *
 * Rules:
 *   - unattempted: no attempts in this language
 *   - struggling:  the latest attempt was read_solution or failed
 *   - mastered:    the latest two attempts were both solved_clean and the item is not due
 *   - due:         the SRS problem item for this language is due now
 * Primary status priority: unattempted > due > struggling > mastered > learning.
 * Filters match on the flags, so a struggling item that is also due matches both.
 */
import type { AttemptOutcome } from "@/types";

export const PROBLEM_STATUSES = ["unattempted", "due", "struggling", "mastered", "learning"] as const;
export type ProblemStatus = (typeof PROBLEM_STATUSES)[number];

export const STATUS_LABELS: Record<ProblemStatus, string> = {
  unattempted: "Unattempted",
  due: "Due",
  struggling: "Struggling",
  mastered: "Mastered",
  learning: "Learning",
};

/** The minimum attempt shape needed to compute a status. */
export type StatusAttempt = {
  outcome: AttemptOutcome;
  startedAt: Date | string;
};

export type ProblemStatusInfo = {
  status: ProblemStatus;
  due: boolean;
  struggling: boolean;
  mastered: boolean;
  attemptCount: number;
  lastAttemptAt: Date | null;
  lastOutcome: AttemptOutcome | null;
};

const STRUGGLING_OUTCOMES: readonly AttemptOutcome[] = ["read_solution", "failed"];

function toTime(value: Date | string): number {
  const t = (value instanceof Date ? value : new Date(value)).getTime();
  return Number.isNaN(t) ? 0 : t;
}

/**
 * Computes the status of one problem in one language.
 * @param attempts the user's attempts for this problem in this language (any order)
 * @param isDue    whether the SRS "problem" review item for this language is due now
 */
export function computeProblemStatus(attempts: readonly StatusAttempt[], isDue: boolean): ProblemStatusInfo {
  const sorted = [...attempts].sort((a, b) => toTime(b.startedAt) - toTime(a.startedAt));
  const latest = sorted[0];
  const previous = sorted[1];
  const due = isDue;
  const struggling = !!latest && STRUGGLING_OUTCOMES.includes(latest.outcome);
  const mastered =
    !!latest && !!previous && latest.outcome === "solved_clean" && previous.outcome === "solved_clean" && !due;

  let status: ProblemStatus;
  if (!latest) status = "unattempted";
  else if (due) status = "due";
  else if (struggling) status = "struggling";
  else if (mastered) status = "mastered";
  else status = "learning";

  return {
    status,
    due,
    struggling,
    mastered,
    attemptCount: sorted.length,
    lastAttemptAt: latest ? new Date(toTime(latest.startedAt)) : null,
    lastOutcome: latest?.outcome ?? null,
  };
}

/** Whether a status matches a status filter value (flag-based, see module docs). */
export function matchesStatus(info: ProblemStatusInfo, filter: ProblemStatus): boolean {
  switch (filter) {
    case "unattempted":
      return info.attemptCount === 0;
    case "due":
      return info.due;
    case "struggling":
      return info.struggling;
    case "mastered":
      return info.mastered;
    case "learning":
      return info.status === "learning";
  }
}

export function isProblemStatus(value: unknown): value is ProblemStatus {
  return typeof value === "string" && (PROBLEM_STATUSES as readonly string[]).includes(value);
}
