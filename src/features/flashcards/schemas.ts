/**
 * Zod schemas for flashcard input and URL params. Client-safe (no DB imports).
 */
import { z } from "zod";

import { LANGUAGE_IDS, isLanguage, type Language } from "@/lib/language";

export const FLASHCARD_DECKS = ["trigger", "syntax", "complexity"] as const;
export const DECK_LABELS: Record<(typeof FLASHCARD_DECKS)[number], string> = {
  trigger: "Trigger",
  syntax: "Syntax",
  complexity: "Complexity",
};

export const FRONT_MAX = 1000;
export const BACK_MAX = 4000;
export const SEARCH_MAX = 200;
export const BROWSE_PAGE_SIZE = 30;

const languageSchema = z.enum(LANGUAGE_IDS);
const deckSchema = z.enum(FLASHCARD_DECKS);

const cardFields = {
  deck: deckSchema,
  /** Required for deck "syntax", must be null/omitted otherwise. */
  language: languageSchema.nullish().transform((v) => v ?? null),
  front: z.string().trim().min(1, "Front is required").max(FRONT_MAX),
  back: z.string().trim().min(1, "Back is required").max(BACK_MAX),
  patternId: z
    .union([z.uuid(), z.literal("")])
    .nullish()
    .transform((v) => (v ? v : null)),
};

type CardShape = { deck: string; language: string | null };

function refineLanguage(card: CardShape, ctx: z.RefinementCtx) {
  if (card.deck === "syntax" && !card.language) {
    ctx.addIssue({ code: "custom", path: ["language"], message: "Syntax cards need a language" });
  }
  if (card.deck !== "syntax" && card.language) {
    ctx.addIssue({ code: "custom", path: ["language"], message: "Only syntax cards have a language" });
  }
}

/** New custom card. */
export const flashcardInputSchema = z.strictObject(cardFields).superRefine(refineLanguage);
export type FlashcardInput = z.output<typeof flashcardInputSchema>;

/** Edit of an existing custom card. */
export const flashcardUpdateSchema = z
  .strictObject({ id: z.uuid(), ...cardFields })
  .superRefine(refineLanguage);
export type FlashcardUpdate = z.output<typeof flashcardUpdateSchema>;

export const flashcardIdSchema = z.strictObject({ id: z.uuid() });

export const reviewInputSchema = z.strictObject({
  cardId: z.uuid(),
  rating: z.enum(["again", "hard", "good", "easy"]),
  /** Time spent on the card; clamped to 0..30 min. */
  durationMs: z.number().finite().transform((n) => Math.max(0, Math.min(Math.round(n), 30 * 60_000))),
});

// ---------------------------------------------------------------------------
// URL search params
// ---------------------------------------------------------------------------

export type RawSearchParams = Record<string, string | string[] | undefined>;

/** First value of a search param. */
export function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

export const STUDY_DECKS = ["trigger", "syntax", "complexity", "all"] as const;
export type StudyDeck = (typeof STUDY_DECKS)[number];
/** "both" = no language filter (every language). Absent = the user's preferred language. */
export type StudyLanguage = Language | "both";

export type StudyParams = {
  deck: StudyDeck;
  language: StudyLanguage | null;
  /** Only my own custom cards. */
  mine: boolean;
  /** Include new (never-seen) cards. */
  includeNew: boolean;
};

/** Lenient parse: unknown values fall back to defaults. */
export function parseStudyParams(sp: RawSearchParams): StudyParams {
  const deck = first(sp.deck);
  const language = first(sp.language);
  return {
    deck: (STUDY_DECKS as readonly string[]).includes(deck ?? "") ? (deck as StudyDeck) : "all",
    language: isLanguage(language) || language === "both" ? language : null,
    mine: first(sp.mine) === "1",
    includeNew: first(sp.new) !== "0",
  };
}

export const BROWSE_DECKS = ["all", ...FLASHCARD_DECKS] as const;
export type BrowseDeck = (typeof BROWSE_DECKS)[number];
export const BROWSE_LANGS = ["all", ...LANGUAGE_IDS, "neutral"] as const;
export type BrowseLang = (typeof BROWSE_LANGS)[number];

export type BrowseParams = {
  q: string;
  deck: BrowseDeck;
  lang: BrowseLang;
  mine: boolean;
  page: number;
};

export function parseBrowseParams(sp: RawSearchParams): BrowseParams {
  const deck = first(sp.deck);
  const lang = first(sp.lang);
  const page = Number.parseInt(first(sp.page) ?? "1", 10);
  return {
    q: (first(sp.q) ?? "").trim().slice(0, SEARCH_MAX),
    deck: (BROWSE_DECKS as readonly string[]).includes(deck ?? "") ? (deck as BrowseDeck) : "all",
    lang: (BROWSE_LANGS as readonly string[]).includes(lang ?? "") ? (lang as BrowseLang) : "all",
    mine: first(sp.mine) === "1",
    page: Number.isFinite(page) && page >= 1 ? Math.min(page, 10_000) : 1,
  };
}

/** Builds a query string from browse params, omitting defaults. */
export function browseHref(p: Partial<BrowseParams>): string {
  const sp = new URLSearchParams();
  if (p.q) sp.set("q", p.q);
  if (p.deck && p.deck !== "all") sp.set("deck", p.deck);
  if (p.lang && p.lang !== "all") sp.set("lang", p.lang);
  if (p.mine) sp.set("mine", "1");
  if (p.page && p.page > 1) sp.set("page", String(p.page));
  const qs = sp.toString();
  return qs ? `/flashcards/browse?${qs}` : "/flashcards/browse";
}

export function studyHref(p: Partial<StudyParams>): string {
  const sp = new URLSearchParams();
  sp.set("deck", p.deck ?? "all");
  if (p.language) sp.set("language", p.language);
  if (p.mine) sp.set("mine", "1");
  if (p.includeNew === false) sp.set("new", "0");
  return `/flashcards/study?${sp.toString()}`;
}

/** Escapes LIKE wildcards so user input is matched literally. */
export function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}
