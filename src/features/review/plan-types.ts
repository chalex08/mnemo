/**
 * Types for the session builder (feature 8). Shared by the pure planner (planner.ts),
 * the server loader that builds its input, and the checklist UI. Type-only and client-safe.
 */
import type { Difficulty, Language, ReviewItemType } from "@/types";

/** Session language choice: one language, or "both" (every language). */
export type PlanLanguage = Language | "both";

/** One due review item, already hydrated with a title and link. */
export type PlannerDueItem = {
  reviewItemId: string;
  itemType: ReviewItemType;
  refId: string;
  /** Set for template/problem items, null for flashcard/recognition. */
  language: Language | null;
  title: string;
  /** Where to do it (template/problem); flashcard/recognition are done inline on /today. */
  href: string | null;
  due: Date;
};

/** A friend's challenge to the user that the user has accepted (status "accepted"). */
export type PlannerChallenge = {
  challengeId: string;
  problemId: string;
  slug: string;
  title: string;
  /** null = either language is fine. */
  language: Language | null;
  fromDisplayName: string;
  createdAt: Date;
};

/** A problem linked to a pattern, with the languages the user has already attempted it in. */
export type PlannerCandidateProblem = {
  problemId: string;
  slug: string;
  title: string;
  difficulty: Difficulty;
  attemptedLanguages: Language[];
};

/** A pattern in learning order (orderIndex) with the user's mastery per language (0–100). */
export type PlannerPattern = {
  patternId: string;
  slug: string;
  name: string;
  orderIndex: number;
  mastery: Record<Language, number>;
  mastered: Record<Language, boolean>;
  problems: PlannerCandidateProblem[];
};

export type PlannerInput = {
  /** Available minutes (1–240). */
  minutes: number;
  language: PlanLanguage;
  /** The user's global language; breaks ties when `language` is "both". */
  preferredLanguage: Language;
  /** Due items, oldest due first. */
  due: PlannerDueItem[];
  /** Accepted challenges, any order (the planner picks the oldest that fits). */
  challenges: PlannerChallenge[];
  /** All patterns (any order; the planner sorts by orderIndex). */
  patterns: PlannerPattern[];
  /** How many recognition items exist (caps the sprint size). */
  recognitionPoolSize: number;
  /** Estimate for a new problem or challenge, in seconds (usually problemTimerMinutes * 60). */
  newProblemSeconds: number;
};

export type PlanStepKind = "review" | "challenge" | "new_problem" | "recognition_sprint";

export type PlanStep = {
  /** Stable id within a plan, e.g. "review:<reviewItemId>", "challenge:<id>", "new:<problemId>:<lang>", "sprint". */
  id: string;
  kind: PlanStepKind;
  title: string;
  /** Short reason/subtitle, e.g. "Overdue template", "From Ada", "Next pattern: Sliding Window". */
  detail: string;
  /** Link to do the step; null when it is done inline on /today (flashcards, recognition, sprint). */
  href: string | null;
  language: Language | null;
  estimateSeconds: number;
  /** kind = "review" */
  reviewItemId?: string;
  /** kind = "review" collapsed step (all flashcards / all recognition items): the included review item ids. */
  reviewItemIds?: string[];
  itemType?: ReviewItemType;
  refId?: string;
  /** kind = "challenge" | "new_problem" */
  problemId?: string;
  challengeId?: string;
  patternId?: string;
  /** kind = "recognition_sprint": number of items. */
  count?: number;
};

export type SessionPlan = {
  budgetSeconds: number;
  totalSeconds: number;
  steps: PlanStep[];
  /** Due reviews that didn't fit in the budget. */
  skippedReviews: number;
};
