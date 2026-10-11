/**
 * Server-only loaders for the unified review queue on /today (feature 7).
 * Spaced-repetition reads go through @/lib/srs (getDueItems) or the read-only adapter in ./srs-read.
 */
import "server-only";
import { and, asc, eq, inArray, isNull, or, sql } from "drizzle-orm";

import { db } from "@/db";
import { challenges, flashcards, patterns, problems, recognitionItems } from "@/db/schema";
import { getDueItems } from "@/lib/srs";
import { endOfDay, startOfDay } from "@/lib/srs/core";
import type { ReviewItem } from "@/types";

import { problemHref, templateHref } from "./planner";
import { countNewFlashcardsIntroducedSince, getItemsReviewedSince } from "./srs-read";
import type {
  PatternOption,
  QueueFlashcard,
  QueueLanguage,
  QueueProblem,
  QueueRecognition,
  QueueTemplate,
  RecognitionAnswer,
  SerializedCardFields,
  TodayQueue,
} from "./types";

/** Max due items loaded for the queue. */
export { problemHref, templateHref };

export const TODAY_QUEUE_LIMIT = 500;

export type TodayQueueOptions = {
  language: QueueLanguage;
  /** IANA time zone used for "today". */
  timeZone: string;
  /** Daily cap for new (state 0) flashcards (settings.newFlashcardsPerDay). */
  newFlashcardsPerDay: number;
  /** Reference time (tests only; default now). */
  now?: Date;
};

function serializeCard(item: ReviewItem): SerializedCardFields {
  return {
    due: item.due.toISOString(),
    stability: item.stability,
    difficulty: item.difficulty,
    elapsedDays: item.elapsedDays,
    scheduledDays: item.scheduledDays,
    learningSteps: item.learningSteps,
    reps: item.reps,
    lapses: item.lapses,
    state: item.state,
    lastReview: item.lastReview ? item.lastReview.toISOString() : null,
  };
}

/** Recognition items with their answers, keyed by recognition_items.id. */
async function loadRecognitionContent(ids: string[]) {
  if (ids.length === 0) return new Map<string, { summary: string; answer: RecognitionAnswer }>();
  const rows = await db
    .select({
      id: recognitionItems.id,
      summary: recognitionItems.summary,
      patternId: patterns.id,
      slug: patterns.slug,
      name: patterns.name,
      dataStructure: recognitionItems.answerDataStructure,
      complexity: recognitionItems.answerComplexity,
    })
    .from(recognitionItems)
    .innerJoin(patterns, eq(patterns.id, recognitionItems.answerPatternId))
    .where(inArray(recognitionItems.id, ids));
  return new Map(rows.map((r) => [r.id, toRecognitionContent(r)]));
}

type RecognitionRow = {
  id: string;
  summary: string;
  patternId: string;
  slug: string;
  name: string;
  dataStructure: string;
  complexity: string;
};

function toRecognitionContent(r: RecognitionRow): { summary: string; answer: RecognitionAnswer } {
  return {
    summary: r.summary,
    answer: {
      patternId: r.patternId,
      slug: r.slug,
      name: r.name,
      dataStructure: r.dataStructure,
      complexity: r.complexity,
    },
  };
}

/**
 * Everything due by the end of local today, grouped by type and hydrated with content, plus
 * the templates/problems already done today (so the page can show them as done rows).
 *
 * - `language`: a single language keeps that language's templates/problems/syntax cards plus
 *   language-neutral items; "both" keeps everything.
 * - New flashcards (state 0) are capped at `newFlashcardsPerDay` minus the cards first seen today.
 */
export async function getTodayQueue(userId: string, opts: TodayQueueOptions): Promise<TodayQueue> {
  const now = opts.now ?? new Date();
  const dayStart = startOfDay(now, opts.timeZone);
  const dayEnd = endOfDay(now, opts.timeZone);
  const language = opts.language === "both" ? undefined : opts.language;

  const [due, reviewedToday, newSeenToday] = await Promise.all([
    getDueItems(userId, { language, now: new Date(dayEnd.getTime() - 1), limit: TODAY_QUEUE_LIMIT }),
    getItemsReviewedSince(userId, dayStart, { types: ["template", "problem"], language }),
    countNewFlashcardsIntroducedSince(userId, dayStart),
  ]);

  const doneIds = new Set(reviewedToday.map((r) => r.id));
  const isOverdue = (item: ReviewItem) => item.due.getTime() < dayStart.getTime();

  // --- Partition by type -----------------------------------------------------
  const newCap = Math.max(0, Math.floor(opts.newFlashcardsPerDay) - newSeenToday);
  let newIncluded = 0;
  let newDeferred = 0;
  const flashcardItems: ReviewItem[] = [];
  const recognitionDue: ReviewItem[] = [];
  const templateItems = new Map<string, ReviewItem>();
  const problemItems = new Map<string, ReviewItem>();
  for (const item of due) {
    switch (item.itemType) {
      case "flashcard":
        if (item.state === 0) {
          if (newIncluded >= newCap) {
            newDeferred += 1;
            break;
          }
          newIncluded += 1;
        }
        flashcardItems.push(item);
        break;
      case "recognition":
        recognitionDue.push(item);
        break;
      case "template":
        templateItems.set(item.id, item);
        break;
      case "problem":
        problemItems.set(item.id, item);
        break;
    }
  }
  // Done-today rows that are no longer due.
  for (const item of reviewedToday) {
    if (item.itemType === "template" && !templateItems.has(item.id)) templateItems.set(item.id, item);
    if (item.itemType === "problem" && !problemItems.has(item.id)) problemItems.set(item.id, item);
  }

  // --- Hydrate (one query per type) -------------------------------------------
  const flashcardIds = flashcardItems.map((i) => i.refId);
  const recognitionIds = recognitionDue.map((i) => i.refId);
  const patternIds = [...new Set([...templateItems.values()].map((i) => i.refId))];
  const problemIds = [...new Set([...problemItems.values()].map((i) => i.refId))];

  const [cardRows, recognitionContent, patternRows, problemRows] = await Promise.all([
    flashcardIds.length
      ? db
          .select({
            id: flashcards.id,
            deck: flashcards.deck,
            language: flashcards.language,
            front: flashcards.front,
            back: flashcards.back,
          })
          .from(flashcards)
          .where(
            and(
              inArray(flashcards.id, flashcardIds),
              or(isNull(flashcards.createdBy), eq(flashcards.createdBy, userId)),
            ),
          )
      : Promise.resolve([]),
    loadRecognitionContent(recognitionIds),
    patternIds.length
      ? db
          .select({ id: patterns.id, slug: patterns.slug, name: patterns.name })
          .from(patterns)
          .where(inArray(patterns.id, patternIds))
      : Promise.resolve([]),
    problemIds.length
      ? db
          .select({ id: problems.id, slug: problems.slug, title: problems.title, difficulty: problems.difficulty })
          .from(problems)
          .where(inArray(problems.id, problemIds))
      : Promise.resolve([]),
  ]);

  const cardById = new Map(cardRows.map((c) => [c.id, c]));
  const patternById = new Map(patternRows.map((p) => [p.id, p]));
  const problemById = new Map(problemRows.map((p) => [p.id, p]));

  const queueFlashcards: QueueFlashcard[] = [];
  for (const item of flashcardItems) {
    const card = cardById.get(item.refId);
    if (!card) continue;
    queueFlashcards.push({
      reviewItemId: item.id,
      flashcardId: card.id,
      deck: card.deck,
      language: card.language,
      front: card.front,
      back: card.back,
      card: serializeCard(item),
      isNew: item.state === 0,
      overdue: isOverdue(item),
    });
  }

  const queueRecognition: QueueRecognition[] = [];
  for (const item of recognitionDue) {
    const content = recognitionContent.get(item.refId);
    if (!content) continue;
    queueRecognition.push({
      itemId: item.refId,
      reviewItemId: item.id,
      summary: content.summary,
      answer: content.answer,
      due: item.due.toISOString(),
      overdue: isOverdue(item),
    });
  }

  const pendingFirst = <T extends { done: boolean; due: string }>(a: T, b: T) =>
    Number(a.done) - Number(b.done) || a.due.localeCompare(b.due);

  const queueTemplates: QueueTemplate[] = [];
  for (const item of templateItems.values()) {
    const pattern = patternById.get(item.refId);
    if (!pattern || !item.language) continue;
    const done = doneIds.has(item.id);
    queueTemplates.push({
      reviewItemId: item.id,
      patternId: pattern.id,
      slug: pattern.slug,
      name: pattern.name,
      language: item.language,
      due: item.due.toISOString(),
      overdue: !done && isOverdue(item),
      done,
      href: templateHref(pattern.slug, item.language),
    });
  }
  queueTemplates.sort(pendingFirst);

  const queueProblems: QueueProblem[] = [];
  for (const item of problemItems.values()) {
    const problem = problemById.get(item.refId);
    if (!problem || !item.language) continue;
    const done = doneIds.has(item.id);
    queueProblems.push({
      reviewItemId: item.id,
      problemId: problem.id,
      slug: problem.slug,
      title: problem.title,
      difficulty: problem.difficulty,
      language: item.language,
      due: item.due.toISOString(),
      overdue: !done && isOverdue(item),
      done,
      href: problemHref(problem.slug, item.language),
    });
  }
  queueProblems.sort(pendingFirst);

  const countDone = (rows: { done: boolean }[]) => rows.filter((r) => r.done).length;
  const templatesDone = countDone(queueTemplates);
  const problemsDone = countDone(queueProblems);
  const total = queueFlashcards.length + queueRecognition.length + queueTemplates.length + queueProblems.length;
  const overdue =
    queueFlashcards.filter((f) => f.overdue).length +
    queueRecognition.filter((r) => r.overdue).length +
    queueTemplates.filter((t) => t.overdue).length +
    queueProblems.filter((p) => p.overdue).length;

  return {
    language: opts.language,
    timeZone: opts.timeZone,
    dayStart: dayStart.toISOString(),
    dayEnd: dayEnd.toISOString(),
    flashcards: queueFlashcards,
    recognition: queueRecognition,
    templates: queueTemplates,
    problems: queueProblems,
    counts: {
      flashcards: { pending: queueFlashcards.length, done: 0 },
      recognition: { pending: queueRecognition.length, done: 0 },
      templates: { pending: queueTemplates.length - templatesDone, done: templatesDone },
      problems: { pending: queueProblems.length - problemsDone, done: problemsDone },
      total,
      done: templatesDone + problemsDone,
      newFlashcards: queueFlashcards.filter((f) => f.isNew).length,
      newFlashcardsDeferred: newDeferred,
    },
    overdue,
  };
}

/** Number of challenges sent to the user that are still pending. Read-only. */
export async function getPendingChallengeCount(userId: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(challenges)
    .where(and(eq(challenges.toUserId, userId), eq(challenges.status, "pending")));
  return row?.n ?? 0;
}

/** Every pattern (id, slug, name) in learning order, for the recognition picker. */
export async function getPatternOptions(): Promise<PatternOption[]> {
  return db
    .select({ id: patterns.id, slug: patterns.slug, name: patterns.name })
    .from(patterns)
    .orderBy(asc(patterns.orderIndex), asc(patterns.name));
}

/** `count` random recognition items (any user may use any item), hydrated like queue items. */
export async function getRandomRecognitionItems(count: number): Promise<QueueRecognition[]> {
  const rows = await db
    .select({
      id: recognitionItems.id,
      summary: recognitionItems.summary,
      patternId: patterns.id,
      slug: patterns.slug,
      name: patterns.name,
      dataStructure: recognitionItems.answerDataStructure,
      complexity: recognitionItems.answerComplexity,
    })
    .from(recognitionItems)
    .innerJoin(patterns, eq(patterns.id, recognitionItems.answerPatternId))
    .orderBy(sql`random()`)
    .limit(count);
  return rows.map((r) => ({
    itemId: r.id,
    reviewItemId: null,
    ...toRecognitionContent(r),
    due: null,
    overdue: false,
  }));
}

/** A recognition item's answer, or null if the item doesn't exist. */
export async function getRecognitionAnswer(itemId: string): Promise<RecognitionAnswer | null> {
  const content = await loadRecognitionContent([itemId]);
  return content.get(itemId)?.answer ?? null;
}
