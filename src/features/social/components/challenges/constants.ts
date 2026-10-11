import type { AttemptOutcome } from "@/types";

export const CHALLENGE_TABS = ["incoming", "sent", "completed"] as const;
export type ChallengeTab = (typeof CHALLENGE_TABS)[number];

export function isChallengeTab(value: unknown): value is ChallengeTab {
  return typeof value === "string" && (CHALLENGE_TABS as readonly string[]).includes(value);
}

export const OUTCOME_LABELS: Record<AttemptOutcome, string> = {
  solved_clean: "Solved clean",
  solved_hints: "Solved with hints",
  read_solution: "Read the solution",
  failed: "Not solved",
};
