/**
 * DB queries for recognition sprints (item selection, grading lookups). Server-only.
 * Stats/aggregates for dashboards live in ./stats.ts.
 */
import "server-only";
import { and, asc, eq, gte, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { activityEvents, patterns, recognitionAttempts, recognitionItems } from "@/db/schema";
import { WEAKEST_PATTERN_COUNT, type SprintScope } from "./core";

export type SprintPatternOption = { id: string; name: string; slug: string; category: string; itemCount: number };

/** Every pattern (for the answer picker) with how many recognition items it has, in curriculum order. */
export async function getSprintPatternOptions(): Promise<SprintPatternOption[]> {
  return db
    .select({
      id: patterns.id,
      name: patterns.name,
      slug: patterns.slug,
      category: patterns.category,
      itemCount: sql<number>`count(${recognitionItems.id})::int`,
    })
    .from(patterns)
    .leftJoin(recognitionItems, eq(recognitionItems.answerPatternId, patterns.id))
    .groupBy(patterns.id)
    .orderBy(asc(patterns.orderIndex), asc(patterns.name));
}

/** Total number of recognition items. */
export async function countRecognitionItems(): Promise<number> {
  const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(recognitionItems);
  return row?.n ?? 0;
}

/**
 * Patterns with recognition items, weakest first for `userId`: lowest recognition accuracy first
 * (untried patterns after tried ones), ties broken by fewest attempts (least practised).
 */
export async function getWeakestPatterns(
  userId: string,
): Promise<Array<{ patternId: string; attempts: number; correct: number; itemCount: number }>> {
  const rows = await db
    .select({
      patternId: recognitionItems.answerPatternId,
      itemCount: sql<number>`count(distinct ${recognitionItems.id})::int`,
      attempts: sql<number>`count(${recognitionAttempts.id})::int`,
      correct: sql<number>`count(${recognitionAttempts.id}) filter (where ${recognitionAttempts.correct})::int`,
    })
    .from(recognitionItems)
    .leftJoin(
      recognitionAttempts,
      and(eq(recognitionAttempts.itemId, recognitionItems.id), eq(recognitionAttempts.userId, userId)),
    )
    .groupBy(recognitionItems.answerPatternId)
    .orderBy(
      sql`(count(${recognitionAttempts.id}) filter (where ${recognitionAttempts.correct}))::float / nullif(count(${recognitionAttempts.id}), 0) asc nulls last`,
      sql`count(${recognitionAttempts.id}) asc`,
    );
  return rows;
}

/** Picks the pattern ids for "my weakest": at least WEAKEST_PATTERN_COUNT, more until `length` items are covered. */
export function pickWeakestPatternIds(
  ranked: Array<{ patternId: string; itemCount: number }>,
  length: number,
): string[] {
  const ids: string[] = [];
  let covered = 0;
  for (const p of ranked) {
    if (ids.length >= WEAKEST_PATTERN_COUNT && covered >= length) break;
    ids.push(p.patternId);
    covered += p.itemCount;
  }
  return ids;
}

/**
 * Random recognition items for a sprint (ids + scenario summaries only — never answers).
 * `scope: "patterns"` restricts to `patternIds`; `"weakest"` uses {@link getWeakestPatterns}.
 */
export async function pickSprintItems(
  userId: string,
  opts: { scope: SprintScope; patternIds?: string[]; length: number },
): Promise<Array<{ id: string; summary: string }>> {
  let patternIds: string[] | null = null;
  if (opts.scope === "patterns") patternIds = opts.patternIds ?? [];
  if (opts.scope === "weakest") patternIds = pickWeakestPatternIds(await getWeakestPatterns(userId), opts.length);
  if (patternIds && patternIds.length === 0) return [];
  return db
    .select({ id: recognitionItems.id, summary: recognitionItems.summary })
    .from(recognitionItems)
    .where(patternIds ? inArray(recognitionItems.answerPatternId, patternIds) : undefined)
    .orderBy(sql`random()`)
    .limit(opts.length);
}

/** Answer for one recognition item (for grading / reveal), or null if it doesn't exist. */
export async function getRecognitionAnswer(itemId: string) {
  const [row] = await db
    .select({
      id: recognitionItems.id,
      answerPatternId: recognitionItems.answerPatternId,
      answerDataStructure: recognitionItems.answerDataStructure,
      answerComplexity: recognitionItems.answerComplexity,
      patternName: patterns.name,
      patternSlug: patterns.slug,
    })
    .from(recognitionItems)
    .innerJoin(patterns, eq(patterns.id, recognitionItems.answerPatternId))
    .where(eq(recognitionItems.id, itemId))
    .limit(1);
  return row ?? null;
}

/** Whether a pattern id exists. */
export async function patternExists(patternId: string): Promise<boolean> {
  const rows = await db.select({ id: patterns.id }).from(patterns).where(eq(patterns.id, patternId)).limit(1);
  return rows.length > 0;
}

/**
 * The user's own recognition attempts among `attemptIds` created at or after `since`,
 * with the answer pattern — used to recompute a finished sprint's score server-side.
 */
export async function getOwnSprintAttempts(userId: string, attemptIds: string[], since: Date) {
  if (attemptIds.length === 0) return [];
  return db
    .select({
      id: recognitionAttempts.id,
      correct: recognitionAttempts.correct,
      responseMs: recognitionAttempts.responseMs,
      createdAt: recognitionAttempts.createdAt,
      patternId: patterns.id,
      patternName: patterns.name,
      patternSlug: patterns.slug,
    })
    .from(recognitionAttempts)
    .innerJoin(recognitionItems, eq(recognitionItems.id, recognitionAttempts.itemId))
    .innerJoin(patterns, eq(patterns.id, recognitionItems.answerPatternId))
    .where(
      and(
        eq(recognitionAttempts.userId, userId),
        inArray(recognitionAttempts.id, attemptIds),
        gte(recognitionAttempts.createdAt, since),
      ),
    )
    .orderBy(asc(recognitionAttempts.createdAt));
}

/** Inserts one recognition attempt for `userId` and returns its id. */
export async function insertRecognitionAttempt(values: {
  userId: string;
  itemId: string;
  chosenPatternId: string | null;
  chosenComplexity: string | null;
  correct: boolean;
  responseMs: number;
}): Promise<string> {
  const [row] = await db.insert(recognitionAttempts).values(values).returning({ id: recognitionAttempts.id });
  return row.id;
}

/** Whether `userId` already posted the sprint_completed event for the sprint starting at `firstAttemptId`. */
export async function sprintEventExists(userId: string, firstAttemptId: string): Promise<boolean> {
  const rows = await db
    .select({ id: activityEvents.id })
    .from(activityEvents)
    .where(
      and(
        eq(activityEvents.userId, userId),
        eq(activityEvents.type, "sprint_completed"),
        sql`${activityEvents.payload}->>'firstAttemptId' = ${firstAttemptId}`,
      ),
    )
    .limit(1);
  return rows.length > 0;
}
