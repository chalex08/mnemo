/**
 * Flashcard data access (server-only). Every function takes the acting user's id and only ever
 * returns cards visible to them: seeded cards (created_by null) plus their own custom cards.
 *
 * Spaced repetition goes through @/lib/srs. The only direct review_items access here is
 * READ-ONLY (finding never-seen cards, per-deck counts, new cards introduced today) — see the
 * change request for a helper in the feature report.
 */
import "server-only";
import { and, asc, eq, gte, ilike, inArray, isNull, notExists, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { flashcards, patterns, reviewItems } from "@/db/schema";
import { getDueItems } from "@/lib/srs";
import { startOfDay, type CardFields } from "@/lib/srs/core";
import { LANGUAGE_IDS, isLanguage } from "@/lib/language";
import type { FlashcardDeck, Language, ReviewItem } from "@/types";
import {
  BROWSE_PAGE_SIZE,
  escapeLike,
  type BrowseParams,
  type FlashcardInput,
  type FlashcardUpdate,
  type StudyDeck,
} from "./schemas";
import type { DeckCounts, FlashcardView, StudyCard } from "./types";

/** Cards the user may see: seeded + their own. */
export function visibleTo(userId: string): SQL {
  return or(isNull(flashcards.createdBy), eq(flashcards.createdBy, userId))!;
}

const cardColumns = {
  id: flashcards.id,
  deck: flashcards.deck,
  language: flashcards.language,
  front: flashcards.front,
  back: flashcards.back,
  patternId: flashcards.patternId,
  patternName: patterns.name,
  createdBy: flashcards.createdBy,
};

type CardRow = {
  id: string;
  deck: FlashcardDeck;
  language: Language | null;
  front: string;
  back: string;
  patternId: string | null;
  patternName: string | null;
  createdBy: string | null;
};

function toView(row: CardRow, userId: string): FlashcardView {
  return {
    id: row.id,
    deck: row.deck,
    language: row.language,
    front: row.front,
    back: row.back,
    patternId: row.patternId,
    patternName: row.patternName,
    mine: row.createdBy === userId,
  };
}

function selectCards() {
  return db.select(cardColumns).from(flashcards).leftJoin(patterns, eq(patterns.id, flashcards.patternId));
}

/** Join condition: the user's (language-neutral) flashcard review item for each card. */
function myReviewItem(userId: string): SQL {
  return and(
    eq(reviewItems.userId, userId),
    eq(reviewItems.itemType, "flashcard"),
    eq(reviewItems.refId, flashcards.id),
    isNull(reviewItems.language),
  )!;
}

/**
 * Deck + language filter for study queues.
 * - syntax: syntax cards, of `language` if given.
 * - trigger/complexity: that deck (language-neutral).
 * - all: everything; with a language, neutral cards + that language's syntax cards.
 */
export function deckFilter(deck: StudyDeck, language: Language | null): SQL | undefined {
  switch (deck) {
    case "syntax":
      return and(eq(flashcards.deck, "syntax"), language ? eq(flashcards.language, language) : undefined);
    case "trigger":
    case "complexity":
      return eq(flashcards.deck, deck);
    case "all":
      return language ? or(isNull(flashcards.language), eq(flashcards.language, language)) : undefined;
  }
}

// ---------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------

export type DeckOverview = {
  trigger: DeckCounts;
  /** Syntax deck counts per language. */
  syntax: Record<Language, DeckCounts>;
  complexity: DeckCounts;
  all: DeckCounts;
};

const emptyCounts = (): DeckCounts => ({ total: 0, due: 0, unseen: 0 });

/** Per-deck totals, due counts and never-seen counts for the user — one grouped query. */
export async function getDeckOverview(userId: string, now: Date = new Date()): Promise<DeckOverview> {
  const rows = await db
    .select({
      deck: flashcards.deck,
      language: flashcards.language,
      total: sql<number>`count(*)::int`,
      unseen: sql<number>`(count(*) filter (where ${reviewItems.id} is null))::int`,
      due: sql<number>`(count(*) filter (where ${reviewItems.due} <= ${now.toISOString()}::timestamptz))::int`,
    })
    .from(flashcards)
    .leftJoin(reviewItems, myReviewItem(userId))
    .where(visibleTo(userId))
    .groupBy(flashcards.deck, flashcards.language);

  const out: DeckOverview = {
    trigger: emptyCounts(),
    syntax: Object.fromEntries(LANGUAGE_IDS.map((l) => [l, emptyCounts()])) as Record<Language, DeckCounts>,
    complexity: emptyCounts(),
    all: emptyCounts(),
  };
  for (const r of rows) {
    const deck =
      r.deck === "syntax" ? (r.language && isLanguage(r.language) ? out.syntax[r.language] : null) : out[r.deck];
    for (const target of deck ? [deck, out.all] : [out.all]) {
      target.total += r.total;
      target.due += r.due;
      target.unseen += r.unseen;
    }
  }
  return out;
}

/** Flashcard review items the user created since the start of today (= new cards introduced today). */
export async function countNewIntroducedToday(
  userId: string,
  now: Date = new Date(),
  timeZone = "UTC",
): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(reviewItems)
    .where(
      and(
        eq(reviewItems.userId, userId),
        eq(reviewItems.itemType, "flashcard"),
        gte(reviewItems.createdAt, startOfDay(now, timeZone)),
      ),
    );
  return row?.n ?? 0;
}

/** How many new cards the user may still start today. */
export function remainingNewToday(newPerDay: number, introducedToday: number): number {
  return Math.max(0, newPerDay - introducedToday);
}

// ---------------------------------------------------------------------------
// Study queue
// ---------------------------------------------------------------------------

export type StudyQueueOptions = {
  deck: StudyDeck;
  /** null = every language. */
  language: Language | null;
  mine?: boolean;
  includeNew?: boolean;
  /** settings.newFlashcardsPerDay */
  newPerDay: number;
  /** Max due cards in one session (default 200). */
  dueLimit?: number;
  now?: Date;
  timeZone?: string;
};

export type StudyQueue = {
  cards: StudyCard[];
  dueCount: number;
  newCount: number;
  /** Remaining new-card allowance before this queue was built. */
  newAllowance: number;
  introducedToday: number;
};

function cardFieldsOf(item: ReviewItem): CardFields {
  return {
    due: item.due,
    stability: item.stability,
    difficulty: item.difficulty,
    elapsedDays: item.elapsedDays,
    scheduledDays: item.scheduledDays,
    learningSteps: item.learningSteps,
    reps: item.reps,
    lapses: item.lapses,
    state: item.state,
    lastReview: item.lastReview,
  };
}

/**
 * Due cards first (oldest due first, via getDueItems), then never-seen cards capped at
 * newPerDay minus the new cards already introduced today.
 */
export async function getStudyQueue(userId: string, opts: StudyQueueOptions): Promise<StudyQueue> {
  const now = opts.now ?? new Date();
  const dueLimit = Math.max(1, Math.min(opts.dueLimit ?? 200, 1000));
  const filters = and(
    visibleTo(userId),
    deckFilter(opts.deck, opts.language),
    opts.mine ? eq(flashcards.createdBy, userId) : undefined,
  );

  const dueItems = await getDueItems(userId, {
    types: ["flashcard"],
    language: opts.language ?? undefined,
    limit: 1000,
    now,
  });

  const dueCards: StudyCard[] = [];
  if (dueItems.length > 0) {
    const rows = await selectCards().where(
      and(
        filters,
        inArray(
          flashcards.id,
          dueItems.map((i) => i.refId),
        ),
      ),
    );
    const byId = new Map(rows.map((r) => [r.id, r]));
    for (const item of dueItems) {
      const row = byId.get(item.refId);
      if (!row) continue;
      dueCards.push({ ...toView(row, userId), isNew: item.state === 0, review: cardFieldsOf(item) });
      if (dueCards.length >= dueLimit) break;
    }
  }

  const introducedToday = await countNewIntroducedToday(userId, now, opts.timeZone);
  const newAllowance = remainingNewToday(opts.newPerDay, introducedToday);
  let newCards: StudyCard[] = [];
  if ((opts.includeNew ?? true) && newAllowance > 0) {
    const rows = await selectCards()
      .where(
        and(
          filters,
          notExists(db.select({ one: sql`1` }).from(reviewItems).where(myReviewItem(userId))),
        ),
      )
      .orderBy(asc(flashcards.deck), asc(flashcards.language), asc(flashcards.front), asc(flashcards.id))
      .limit(newAllowance);
    newCards = rows.map((r) => ({ ...toView(r, userId), isNew: true, review: null }));
  }

  return {
    cards: [...dueCards, ...newCards],
    dueCount: dueCards.length,
    newCount: newCards.length,
    newAllowance,
    introducedToday,
  };
}

// ---------------------------------------------------------------------------
// Lookup / browse
// ---------------------------------------------------------------------------

/** A single card if the user may see it. */
export async function getVisibleFlashcard(userId: string, id: string): Promise<FlashcardView | null> {
  const [row] = await selectCards()
    .where(and(eq(flashcards.id, id), visibleTo(userId)))
    .limit(1);
  return row ? toView(row, userId) : null;
}

/** Visible cards among `ids` (order not preserved). */
export async function getVisibleFlashcardsByIds(userId: string, ids: readonly string[]): Promise<FlashcardView[]> {
  if (ids.length === 0) return [];
  const rows = await selectCards().where(and(inArray(flashcards.id, [...ids]), visibleTo(userId)));
  return rows.map((r) => toView(r, userId));
}

export type BrowseResult = {
  items: FlashcardView[];
  total: number;
  page: number;
  pageCount: number;
  pageSize: number;
};

/** Paginated, filtered card list (search is a server-side ILIKE on front/back). */
export async function browseFlashcards(
  userId: string,
  params: BrowseParams,
  pageSize: number = BROWSE_PAGE_SIZE,
): Promise<BrowseResult> {
  const pattern = params.q ? `%${escapeLike(params.q)}%` : null;
  const where = and(
    visibleTo(userId),
    params.mine ? eq(flashcards.createdBy, userId) : undefined,
    params.deck !== "all" ? eq(flashcards.deck, params.deck) : undefined,
    params.lang === "neutral"
      ? isNull(flashcards.language)
      : params.lang !== "all"
        ? eq(flashcards.language, params.lang)
        : undefined,
    pattern ? or(ilike(flashcards.front, pattern), ilike(flashcards.back, pattern)) : undefined,
  );

  const [{ total }] = await db.select({ total: sql<number>`count(*)::int` }).from(flashcards).where(where);
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(params.page, pageCount);
  const rows = await selectCards()
    .where(where)
    .orderBy(
      // own cards first, then by deck / language / front
      sql`(${flashcards.createdBy} is null)`,
      asc(flashcards.deck),
      asc(flashcards.language),
      asc(flashcards.front),
      asc(flashcards.id),
    )
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  return { items: rows.map((r) => toView(r, userId)), total, page, pageCount, pageSize };
}

/** Pattern choices for the custom-card dialog. */
export async function listPatternOptions(): Promise<{ id: string; name: string }[]> {
  return db
    .select({ id: patterns.id, name: patterns.name })
    .from(patterns)
    .orderBy(asc(patterns.orderIndex), asc(patterns.name));
}

async function patternExists(id: string): Promise<boolean> {
  const rows = await db.select({ id: patterns.id }).from(patterns).where(eq(patterns.id, id)).limit(1);
  return rows.length > 0;
}

// ---------------------------------------------------------------------------
// Mutations (own cards only)
// ---------------------------------------------------------------------------

export class UnknownPatternError extends Error {
  constructor() {
    super("Unknown pattern");
    this.name = "UnknownPatternError";
  }
}

/** Creates a private custom card owned by `userId`. */
export async function createOwnFlashcard(userId: string, input: FlashcardInput): Promise<{ id: string }> {
  if (input.patternId && !(await patternExists(input.patternId))) throw new UnknownPatternError();
  const [row] = await db
    .insert(flashcards)
    .values({
      deck: input.deck,
      language: input.language,
      front: input.front,
      back: input.back,
      patternId: input.patternId,
      createdBy: userId,
    })
    .returning({ id: flashcards.id });
  return row;
}

/** Updates a card only if `userId` created it. Returns false if not found / not theirs. */
export async function updateOwnFlashcard(userId: string, input: FlashcardUpdate): Promise<boolean> {
  if (input.patternId && !(await patternExists(input.patternId))) throw new UnknownPatternError();
  const rows = await db
    .update(flashcards)
    .set({
      deck: input.deck,
      language: input.language,
      front: input.front,
      back: input.back,
      patternId: input.patternId,
    })
    .where(and(eq(flashcards.id, input.id), eq(flashcards.createdBy, userId)))
    .returning({ id: flashcards.id });
  return rows.length > 0;
}

/**
 * Deletes a card only if `userId` created it. Returns false if not found / not theirs.
 * The user's review item for it is left in place (hidden everywhere by @/lib/srs, which skips
 * deleted flashcards) — removing it needs an SRS helper (see change request).
 */
export async function deleteOwnFlashcard(userId: string, id: string): Promise<boolean> {
  const rows = await db
    .delete(flashcards)
    .where(and(eq(flashcards.id, id), eq(flashcards.createdBy, userId)))
    .returning({ id: flashcards.id });
  return rows.length > 0;
}
