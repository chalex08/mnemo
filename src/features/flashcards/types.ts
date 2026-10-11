/**
 * Client-safe types shared by the flashcards pages, queries and components.
 */
import type { CardFields } from "@/lib/srs/core";
import type { FlashcardDeck, Language } from "@/types";

/** A flashcard as shown in the UI (never contains another user's private data). */
export type FlashcardView = {
  id: string;
  deck: FlashcardDeck;
  language: Language | null;
  front: string;
  back: string;
  patternId: string | null;
  patternName: string | null;
  /** True if the current user created it (custom, private card). */
  mine: boolean;
};

/** One card in a study queue. `review` is null for a card the user has never seen. */
export type StudyCard = FlashcardView & {
  isNew: boolean;
  review: CardFields | null;
};

/** Counts for one deck tile on the overview. */
export type DeckCounts = {
  total: number;
  due: number;
  /** Cards without a review item yet (not capped by the daily limit). */
  unseen: number;
};
