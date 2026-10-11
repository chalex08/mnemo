/**
 * Recognition-sprint statistics. Server-only; safe for other features (e.g. the dashboard) to import.
 *
 * Sources:
 * - sprint-level numbers come from the user's `sprint_completed` activity events posted by sprints
 *   (`payload.kind === "recognition"`, score in `payload.problemsSolved` / `payload.total`);
 * - attempt-level numbers come from `recognition_attempts`, aggregated in SQL.
 *
 * None of these check permissions: callers showing another member's numbers must check
 * `canViewUserData(viewer, owner)` first. {@link getFriendsBestSprints} only returns the user and
 * their accepted friends.
 *
 * @example
 *   const stats = await getSprintStats(user.id);
 *   const confusions = await getConfusionPairs(user.id, { limit: 5 });
 */
import "server-only";
import { aliasedTable, and, asc, desc, eq, inArray, isNotNull, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { activityEvents, patterns, profiles, recognitionAttempts, recognitionItems } from "@/db/schema";
import { getFriendIds } from "@/lib/social";
import { percent } from "./core";

/** One "actual pattern → pattern I picked" confusion with how often it happened. */
export type ConfusionPair = {
  actualPatternId: string;
  actualPatternName: string;
  actualSlug: string;
  chosenPatternId: string;
  chosenPatternName: string;
  chosenSlug: string;
  count: number;
};

/** A sprint score. `pct` is an integer percent 0–100. */
export type SprintScore = { correct: number; total: number; pct: number };

export type SprintPatternStat = {
  patternId: string;
  name: string;
  slug: string;
  attempts: number;
  correct: number;
  /** Fraction 0–1. */
  accuracy: number;
};

export type SprintStats = {
  /** Number of finished recognition sprints. */
  sprintsCompleted: number;
  /** Highest percentage (ties: more correct, then earliest); null if no sprints. */
  bestScore: SprintScore | null;
  /** Most recent sprint's score; null if no sprints. */
  lastScore: SprintScore | null;
  /** All recognition attempts (sprints included, also unfinished ones). */
  totalAttempts: number;
  /** Fraction 0–1 of correct attempts; null if no attempts. */
  accuracy: number | null;
  /** Mean response time over all attempts; null if no attempts. */
  avgResponseMs: number | null;
  /** Per answer pattern, weakest (lowest accuracy) first. */
  byPattern: SprintPatternStat[];
  /** Latest sprints, newest first (max 10). */
  recent: Array<{ createdAt: Date; correct: number; total: number; pct: number }>;
};

export type FriendSprintBest = {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  correct: number;
  total: number;
  /** Integer percent 0–100. */
  pct: number;
  achievedAt: Date;
  isMe: boolean;
};

const actual = aliasedTable(patterns, "actual_pattern");
const chosen = aliasedTable(patterns, "chosen_pattern");

const sprintCorrect = sql<number>`coalesce((${activityEvents.payload}->>'problemsSolved')::int, 0)`;
const sprintTotal = sql<number>`coalesce((${activityEvents.payload}->>'total')::int, 0)`;
const sprintRatio = sql`(${sprintCorrect})::float / nullif(${sprintTotal}, 0)`;

function sprintEventsWhere(userIds: string[]) {
  return and(
    inArray(activityEvents.userId, userIds),
    eq(activityEvents.type, "sprint_completed"),
    sql`${activityEvents.payload}->>'kind' = 'recognition'`,
  );
}

const toScore = (r: { correct: number; total: number }): SprintScore => ({
  correct: r.correct,
  total: r.total,
  pct: percent(r.correct, r.total),
});

/**
 * The user's most common recognition confusions across their whole history: attempts where they
 * picked a pattern (not a timeout) that wasn't the answer, grouped by (actual → chosen),
 * sorted by count desc (then names). `limit` defaults to 20 (max 100).
 */
export async function getConfusionPairs(userId: string, opts: { limit?: number } = {}): Promise<ConfusionPair[]> {
  const limit = Math.max(1, Math.min(opts.limit ?? 20, 100));
  const count = sql<number>`count(*)::int`;
  return db
    .select({
      actualPatternId: actual.id,
      actualPatternName: actual.name,
      actualSlug: actual.slug,
      chosenPatternId: chosen.id,
      chosenPatternName: chosen.name,
      chosenSlug: chosen.slug,
      count,
    })
    .from(recognitionAttempts)
    .innerJoin(recognitionItems, eq(recognitionItems.id, recognitionAttempts.itemId))
    .innerJoin(actual, eq(actual.id, recognitionItems.answerPatternId))
    .innerJoin(chosen, eq(chosen.id, recognitionAttempts.chosenPatternId))
    .where(
      and(
        eq(recognitionAttempts.userId, userId),
        isNotNull(recognitionAttempts.chosenPatternId),
        ne(recognitionAttempts.chosenPatternId, recognitionItems.answerPatternId),
      ),
    )
    .groupBy(actual.id, actual.name, actual.slug, chosen.id, chosen.name, chosen.slug)
    .orderBy(desc(count), asc(actual.name), asc(chosen.name))
    .limit(limit);
}

/** Sprint-level and attempt-level recognition stats for `userId` (see {@link SprintStats}). */
export async function getSprintStats(userId: string): Promise<SprintStats> {
  const where = sprintEventsWhere([userId]);
  const attemptsCount = sql<number>`count(${recognitionAttempts.id})::int`;
  const attemptsCorrect = sql<number>`(count(${recognitionAttempts.id}) filter (where ${recognitionAttempts.correct}))::int`;

  // Sequential on purpose: >5 concurrent queries on the shared postgres-js pool hang (see CHANGE REQUESTS).
  const [countRow] = await db.select({ n: sql<number>`count(*)::int` }).from(activityEvents).where(where);
  const [best] = await db
    .select({ correct: sprintCorrect, total: sprintTotal })
    .from(activityEvents)
    .where(where)
    .orderBy(sql`${sprintRatio} desc nulls last`, desc(sprintCorrect), asc(activityEvents.createdAt))
    .limit(1);
  const recent = await db
    .select({ createdAt: activityEvents.createdAt, correct: sprintCorrect, total: sprintTotal })
    .from(activityEvents)
    .where(where)
    .orderBy(desc(activityEvents.createdAt))
    .limit(10);
  const [totals] = await db
    .select({
      attempts: attemptsCount,
      correct: attemptsCorrect,
      avgResponseMs: sql<number | null>`round(avg(${recognitionAttempts.responseMs}))::int`,
    })
    .from(recognitionAttempts)
    .where(eq(recognitionAttempts.userId, userId));
  const byPattern = await db
    .select({
      patternId: patterns.id,
      name: patterns.name,
      slug: patterns.slug,
      attempts: attemptsCount,
      correct: attemptsCorrect,
    })
    .from(recognitionAttempts)
    .innerJoin(recognitionItems, eq(recognitionItems.id, recognitionAttempts.itemId))
    .innerJoin(patterns, eq(patterns.id, recognitionItems.answerPatternId))
    .where(eq(recognitionAttempts.userId, userId))
    .groupBy(patterns.id, patterns.name, patterns.slug)
    .orderBy(sql`${attemptsCorrect}::float / ${attemptsCount} asc`, desc(attemptsCount), asc(patterns.name));

  const totalAttempts = totals?.attempts ?? 0;
  return {
    sprintsCompleted: countRow?.n ?? 0,
    bestScore: best ? toScore(best) : null,
    lastScore: recent[0] ? toScore(recent[0]) : null,
    totalAttempts,
    accuracy: totalAttempts > 0 ? totals.correct / totalAttempts : null,
    avgResponseMs: totalAttempts > 0 ? totals.avgResponseMs : null,
    byPattern: byPattern.map((p) => ({ ...p, accuracy: p.attempts > 0 ? p.correct / p.attempts : 0 })),
    recent: recent.map((r) => ({ createdAt: r.createdAt, ...toScore(r) })),
  };
}

/**
 * Best recognition-sprint score of `userId` and each accepted friend (people without a finished
 * sprint are omitted), sorted by percent desc, then correct desc, then earliest.
 */
export async function getFriendsBestSprints(userId: string): Promise<FriendSprintBest[]> {
  const ids = [userId, ...(await getFriendIds(userId))];
  const rows = await db
    .selectDistinctOn([activityEvents.userId], {
      userId: activityEvents.userId,
      username: profiles.username,
      displayName: profiles.displayName,
      avatarUrl: profiles.avatarUrl,
      correct: sprintCorrect,
      total: sprintTotal,
      achievedAt: activityEvents.createdAt,
    })
    .from(activityEvents)
    .innerJoin(profiles, eq(profiles.userId, activityEvents.userId))
    .where(sprintEventsWhere(ids))
    .orderBy(
      activityEvents.userId,
      sql`${sprintRatio} desc nulls last`,
      desc(sprintCorrect),
      asc(activityEvents.createdAt),
    );
  return rows
    .map((r) => ({ ...r, pct: percent(r.correct, r.total), isMe: r.userId === userId }))
    .sort(
      (a, b) =>
        b.pct - a.pct || b.correct - a.correct || a.achievedAt.getTime() - b.achievedAt.getTime(),
    );
}
