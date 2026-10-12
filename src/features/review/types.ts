/**
 * Client-safe types for the unified review queue on /today (feature 7).
 * Everything here is plain, serialisable data (dates are ISO strings) so it can be passed
 * from server components / server actions to client components.
 */
import type { Difficulty, FlashcardDeck, Language, ReviewRating } from "@/types";

/** Queue language choice: the global language only, or "both" (every language). */
export type QueueLanguage = Language | "both";

/** The FSRS columns of a review item, with dates as ISO strings. */
export type SerializedCardFields = {
  due: string;
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  learningSteps: number;
  reps: number;
  lapses: number;
  /** ts-fsrs State: 0 New, 1 Learning, 2 Review, 3 Relearning */
  state: number;
  lastReview: string | null;
};

export type QueueFlashcard = {
  reviewItemId: string;
  flashcardId: string;
  deck: FlashcardDeck;
  /** Set for syntax cards only. */
  language: Language | null;
  front: string;
  back: string;
  card: SerializedCardFields;
  /** Never reviewed (FSRS state 0). */
  isNew: boolean;
  /** Due before the start of local today. */
  overdue: boolean;
};

/** The correct answer of a recognition item. */
export type RecognitionAnswer = {
  patternId: string;
  slug: string;
  name: string;
  dataStructure: string;
  complexity: string;
};

export type QueueRecognition = {
  /** recognition_items.id */
  itemId: string;
  /** The user's review item, or null for sprint items that aren't scheduled. */
  reviewItemId: string | null;
  summary: string;
  answer: RecognitionAnswer;
  /** ISO due date (null for sprint items). */
  due: string | null;
  overdue: boolean;
};

export type QueueTemplate = {
  reviewItemId: string;
  patternId: string;
  slug: string;
  name: string;
  language: Language;
  /** ISO due date. */
  due: string;
  overdue: boolean;
  /** A review log exists for this item today (local day). */
  done: boolean;
  href: string;
};

export type QueueProblem = {
  reviewItemId: string;
  problemId: string;
  slug: string;
  title: string;
  difficulty: Difficulty;
  language: Language;
  due: string;
  overdue: boolean;
  done: boolean;
  href: string;
};

export type QueueTypeCounts = {
  /** Items still to do. */
  pending: number;
  /** Items already done today (templates/problems only; always 0 for quick types at load). */
  done: number;
};

export type TodayQueue = {
  language: QueueLanguage;
  timeZone: string;
  /** Start of local today (ISO). */
  dayStart: string;
  /** Start of local tomorrow (ISO, exclusive). */
  dayEnd: string;
  flashcards: QueueFlashcard[];
  recognition: QueueRecognition[];
  /** Pending templates first (oldest due first), then the ones done today. */
  templates: QueueTemplate[];
  /** Pending problems first (oldest due first), then the ones done today. */
  problems: QueueProblem[];
  counts: {
    flashcards: QueueTypeCounts;
    recognition: QueueTypeCounts;
    templates: QueueTypeCounts;
    problems: QueueTypeCounts;
    /** Every row in today's queue at load, including templates/problems done today. */
    total: number;
    /** Templates/problems done today. */
    done: number;
    /** New (state 0) flashcards included in the queue. */
    newFlashcards: number;
    /** New flashcards that were due but left out because of the daily cap. */
    newFlashcardsDeferred: number;
  };
  /** Pending items due before the start of local today. */
  overdue: number;
};

/** One entry of the recognition pattern picker. */
export type PatternOption = { id: string; slug: string; name: string };

export type RecognitionMode = "due" | "sprint";

export type RecognitionResult = {
  correct: boolean;
  rating: ReviewRating;
  answer: RecognitionAnswer;
};
