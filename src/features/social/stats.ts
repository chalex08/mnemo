/**
 * Per-user practice stats for profiles and the leaderboard, computed directly from the shared
 * tables in a handful of grouped queries (batched over user ids). Server-only.
 * Callers must already have checked canViewUserData for every user id they pass.
 */
import "server-only";
import { and, eq, gte, inArray, sql, type SQL } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import { db } from "@/db";
import {
  activityEvents,
  attempts,
  mockSessions,
  recognitionAttempts,
  reviewLogs,
  studySessions,
  templateDrills,
} from "@/db/schema";
import type { Language } from "@/lib/language";
import { limitDb } from "./db-limit";
import { computeStreaks, startOfWeekUtc } from "./stats-core";

const SOLVED = ["solved_clean", "solved_hints"] as const;
const STREAK_LOOKBACK_DAYS = 730;

export type LanguageCounts = Record<Language, number> & { all: number };

export type UserStats = {
  currentStreak: number;
  longestStreak: number;
  minutesThisWeek: number;
  minutesAllTime: number;
  /** Distinct problems solved (clean or with hints); `all` counts a problem once across languages. */
  solvedAllTime: LanguageCounts;
  solvedThisWeek: LanguageCounts;
};

const emptyCounts = (): LanguageCounts => ({ cpp: 0, python: 0, all: 0 });

function emptyStats(): UserStats {
  return {
    currentStreak: 0,
    longestStreak: 0,
    minutesThisWeek: 0,
    minutesAllTime: 0,
    solvedAllTime: emptyCounts(),
    solvedThisWeek: emptyCounts(),
  };
}

function activeDaysQuery(
  userCol: PgColumn,
  timeCol: PgColumn,
  table: PgTable,
  userIds: string[],
  since: Date,
  extra?: SQL,
) {
  const day = sql<string>`to_char(${timeCol} at time zone 'UTC', 'YYYY-MM-DD')`;
  return db
    .selectDistinct({ userId: sql<string>`${userCol}`, day })
    .from(table)
    .where(and(inArray(userCol, userIds), gte(timeCol, since), extra));
}

/** UTC days on which each user practised anything (sessions, attempts, reviews, drills, recognition, mocks). */
export async function getActiveDays(userIds: string[], now = new Date()): Promise<Map<string, Set<string>>> {
  const since = new Date(now.getTime() - STREAK_LOOKBACK_DAYS * 86_400_000);
  const result = new Map<string, Set<string>>(userIds.map((id) => [id, new Set()]));
  if (userIds.length === 0) return result;
  const parts = await Promise.all([
    limitDb(() =>
      activeDaysQuery(
        studySessions.userId,
        studySessions.startedAt,
        studySessions,
        userIds,
        since,
        sql`${studySessions.minutes} > 0`,
      ),
    ),
    limitDb(() => activeDaysQuery(attempts.userId, attempts.startedAt, attempts, userIds, since)),
    limitDb(() => activeDaysQuery(reviewLogs.userId, reviewLogs.reviewedAt, reviewLogs, userIds, since)),
    limitDb(() => activeDaysQuery(templateDrills.userId, templateDrills.createdAt, templateDrills, userIds, since)),
    limitDb(() =>
      activeDaysQuery(recognitionAttempts.userId, recognitionAttempts.createdAt, recognitionAttempts, userIds, since),
    ),
    limitDb(() => activeDaysQuery(mockSessions.userId, mockSessions.startedAt, mockSessions, userIds, since)),
  ]);
  for (const rows of parts) for (const r of rows) result.get(r.userId)?.add(r.day);
  return result;
}

async function solvedCounts(userIds: string[], since?: Date): Promise<Map<string, LanguageCounts>> {
  const where = and(
    inArray(attempts.userId, userIds),
    inArray(attempts.outcome, [...SOLVED]),
    since ? gte(attempts.startedAt, since) : undefined,
  );
  const [byLanguage, overall] = await Promise.all([
    limitDb(() =>
      db
        .select({
          userId: attempts.userId,
          language: attempts.language,
          count: sql<number>`count(distinct ${attempts.problemId})::int`,
        })
        .from(attempts)
        .where(where)
        .groupBy(attempts.userId, attempts.language),
    ),
    limitDb(() =>
      db
        .select({ userId: attempts.userId, count: sql<number>`count(distinct ${attempts.problemId})::int` })
        .from(attempts)
        .where(where)
        .groupBy(attempts.userId),
    ),
  ]);
  const map = new Map<string, LanguageCounts>(userIds.map((id) => [id, emptyCounts()]));
  for (const r of byLanguage) map.get(r.userId)![r.language] = r.count;
  for (const r of overall) map.get(r.userId)!.all = r.count;
  return map;
}

async function minutes(userIds: string[], since?: Date): Promise<Map<string, number>> {
  const rows = await limitDb(() =>
    db
      .select({ userId: studySessions.userId, minutes: sql<number>`coalesce(sum(${studySessions.minutes}), 0)::int` })
      .from(studySessions)
      .where(and(inArray(studySessions.userId, userIds), since ? gte(studySessions.startedAt, since) : undefined))
      .groupBy(studySessions.userId),
  );
  return new Map(rows.map((r) => [r.userId, r.minutes]));
}

/** Streaks, study time and solved counts for each user id (every id present in the result). */
export async function getUserStats(userIds: string[], now = new Date()): Promise<Map<string, UserStats>> {
  const result = new Map<string, UserStats>(userIds.map((id) => [id, emptyStats()]));
  if (userIds.length === 0) return result;
  const weekStart = startOfWeekUtc(now);
  const [days, weekMinutes, allMinutes, solvedAll, solvedWeek] = await Promise.all([
    getActiveDays(userIds, now),
    minutes(userIds, weekStart),
    minutes(userIds),
    solvedCounts(userIds),
    solvedCounts(userIds, weekStart),
  ]);
  for (const id of userIds) {
    const streaks = computeStreaks(days.get(id) ?? [], now);
    result.set(id, {
      currentStreak: streaks.current,
      longestStreak: streaks.longest,
      minutesThisWeek: weekMinutes.get(id) ?? 0,
      minutesAllTime: allMinutes.get(id) ?? 0,
      solvedAllTime: solvedAll.get(id) ?? emptyCounts(),
      solvedThisWeek: solvedWeek.get(id) ?? emptyCounts(),
    });
  }
  return result;
}

export type SprintBest = { problemsSolved: number; minutes: number; name: string; language: Language | null; at: Date };

/**
 * Best sprint per user from `sprint_completed` events: most problems solved, ties broken by fewer
 * minutes, then the earliest. Optionally only since `since` and/or in one language.
 */
export async function getBestSprints(
  userIds: string[],
  opts: { since?: Date; language?: Language } = {},
): Promise<Map<string, SprintBest>> {
  const result = new Map<string, SprintBest>();
  if (userIds.length === 0) return result;
  const rows = await db
    .select({ userId: activityEvents.userId, payload: activityEvents.payload, createdAt: activityEvents.createdAt })
    .from(activityEvents)
    .where(
      and(
        inArray(activityEvents.userId, userIds),
        eq(activityEvents.type, "sprint_completed"),
        opts.since ? gte(activityEvents.createdAt, opts.since) : undefined,
        opts.language ? sql`${activityEvents.payload}->>'language' = ${opts.language}` : undefined,
      ),
    );
  for (const r of rows) {
    const p = r.payload as { name?: unknown; problemsSolved?: unknown; minutes?: unknown; language?: unknown };
    const candidate: SprintBest = {
      problemsSolved: Number(p.problemsSolved) || 0,
      minutes: Number(p.minutes) || 0,
      name: typeof p.name === "string" ? p.name : "Sprint",
      language: p.language === "cpp" || p.language === "python" ? p.language : null,
      at: r.createdAt,
    };
    const best = result.get(r.userId);
    if (
      !best ||
      candidate.problemsSolved > best.problemsSolved ||
      (candidate.problemsSolved === best.problemsSolved &&
        (candidate.minutes < best.minutes || (candidate.minutes === best.minutes && candidate.at < best.at)))
    ) {
      result.set(r.userId, candidate);
    }
  }
  return result;
}
