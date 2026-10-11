/**
 * Dashboard read queries (study time, streak, review forecast, per-language stats). Server-only.
 * Every query is scoped by userId. Time zones are IANA names; invalid ones fall back to UTC.
 * The optional trailing `opts.now` exists for tests.
 */
import "server-only";
import { and, eq, gt, gte, sql, type AnyColumn } from "drizzle-orm";
import { union } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { attempts, recognitionAttempts, studySessions, templateDrills } from "@/db/schema";
import type { Language } from "@/types";
import { STABILITY_TARGET_DAYS } from "./mastery-core";
import { getDueCountsByLocalDate, getMasteredTemplateCounts, reviewLogLocalDatesQuery } from "./srs-read";
import {
  addDays,
  computeStreak,
  fillForecast,
  fillWeeks,
  localDateString,
  mondayOf,
  safeTimeZone,
  startOfLocalDate,
} from "./stats-core";
import type { ForecastDay, LanguageStats, Streak, StudyTime } from "./types";

type NowOpts = { now?: Date };

const WEEKS = 12;
const STREAK_LOOKBACK_DAYS = 400;
const FORECAST_DAYS = 14;
const SOLVED_OUTCOMES = sql`('solved_clean', 'solved_hints')`;

/** Hours studied (study_sessions.minutes) per local week (Monday start) over the last 12 weeks. */
export async function getStudyTime(
  userId: string,
  timeZone: string,
  weeklyTarget: number,
  opts: NowOpts = {},
): Promise<StudyTime> {
  const tz = safeTimeZone(timeZone);
  const currentMonday = mondayOf(localDateString(opts.now ?? new Date(), tz));
  const firstMonday = addDays(currentMonday, -7 * (WEEKS - 1));
  const rows = await db
    .select({
      weekStart: sql<string>`to_char(date_trunc('week', ${studySessions.startedAt} at time zone ${tz}), 'YYYY-MM-DD')`,
      minutes: sql<number>`coalesce(sum(${studySessions.minutes}), 0)::int`,
    })
    .from(studySessions)
    .where(and(eq(studySessions.userId, userId), gte(studySessions.startedAt, startOfLocalDate(firstMonday, tz))))
    .groupBy(sql`1`);
  const last12Weeks = fillWeeks(
    rows.map((r) => ({ weekStart: r.weekStart, minutes: Number(r.minutes) })),
    currentMonday,
    WEEKS,
  );
  return {
    hoursThisWeek: last12Weeks[last12Weeks.length - 1]?.hours ?? 0,
    weeklyTarget,
    last12Weeks,
  };
}

/**
 * Current/longest streak of active local days. A day is active if it has any review log, problem
 * attempt, template drill, recognition attempt or study session with minutes > 0.
 */
export async function getStreak(userId: string, timeZone: string, opts: NowOpts = {}): Promise<Streak> {
  const tz = safeTimeZone(timeZone);
  const now = opts.now ?? new Date();
  const today = localDateString(now, tz);
  const since = startOfLocalDate(addDays(today, -STREAK_LOOKBACK_DAYS), tz);
  const localDay = (col: AnyColumn) =>
    sql<string>`to_char(${col} at time zone ${tz}, 'YYYY-MM-DD')`.as("day");

  // One query: UNION (deduplicating) of distinct local dates from every activity source.
  // review_logs comes from the read-only srs adapter (./srs-read.ts) — see its header comment.
  const rows = await union(
    reviewLogLocalDatesQuery(userId, tz, since),
    db
      .selectDistinct({ day: localDay(attempts.startedAt) })
      .from(attempts)
      .where(and(eq(attempts.userId, userId), gte(attempts.startedAt, since))),
    db
      .selectDistinct({ day: localDay(templateDrills.createdAt) })
      .from(templateDrills)
      .where(and(eq(templateDrills.userId, userId), gte(templateDrills.createdAt, since))),
    db
      .selectDistinct({ day: localDay(recognitionAttempts.createdAt) })
      .from(recognitionAttempts)
      .where(and(eq(recognitionAttempts.userId, userId), gte(recognitionAttempts.createdAt, since))),
    db
      .selectDistinct({ day: localDay(studySessions.startedAt) })
      .from(studySessions)
      .where(
        and(eq(studySessions.userId, userId), gte(studySessions.startedAt, since), gt(studySessions.minutes, 0)),
      ),
  );
  return computeStreak(
    rows.map((r) => r.day),
    today,
  );
}

/**
 * Review items due per local day for the next 14 days (today first; overdue items count as today).
 * Same language/visibility rule as @/lib/srs getDueItems.
 */
export async function getReviewForecast(
  userId: string,
  timeZone: string,
  language?: Language,
  opts: NowOpts = {},
): Promise<ForecastDay[]> {
  const tz = safeTimeZone(timeZone);
  const today = localDateString(opts.now ?? new Date(), tz);
  const until = startOfLocalDate(addDays(today, FORECAST_DAYS), tz);
  const rows = await getDueCountsByLocalDate(userId, tz, until, language);
  return fillForecast(rows, today, FORECAST_DAYS);
}

/** Per-language totals, always [cpp, python]. */
export async function getLanguageStats(userId: string): Promise<LanguageStats[]> {
  const [attemptRows, templateRows] = await Promise.all([
    db
      .select({
        language: attempts.language,
        problemsSolved: sql<number>`(count(distinct ${attempts.problemId}) filter (where ${attempts.outcome} in ${SOLVED_OUTCOMES}))::int`,
        avgSolveSeconds: sql<
          number | null
        >`round(avg(${attempts.durationSeconds}) filter (where ${attempts.outcome} in ${SOLVED_OUTCOMES}))::int`,
      })
      .from(attempts)
      .where(eq(attempts.userId, userId))
      .groupBy(attempts.language),
    getMasteredTemplateCounts(userId, STABILITY_TARGET_DAYS),
  ]);
  return (["cpp", "python"] as const).map((language) => {
    const a = attemptRows.find((r) => r.language === language);
    const t = templateRows.find((r) => r.language === language);
    return {
      language,
      problemsSolved: Number(a?.problemsSolved ?? 0),
      templatesMastered: t?.count ?? 0,
      avgSolveSeconds: a?.avgSolveSeconds == null ? null : Number(a.avgSolveSeconds),
    };
  });
}
