/**
 * Leaderboard among the viewer and their accepted friends. Server-only.
 * Only the queries the selected metric needs are run.
 */
import "server-only";
import { and, eq, gte, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { attempts, profiles, studySessions } from "@/db/schema";
import { LANGUAGES } from "@/lib/language";
import { getFriendIds } from "@/lib/social";
import { countMastered, type MasteryView } from "../mastery-core";
import { computeMasteryForUsers } from "../mastery";
import { computeStreaks, formatHours, startOfWeekUtc } from "../stats-core";
import { getActiveDays, getBestSprints } from "../stats";
import {
  normalizeLeaderboardState,
  plural,
  rankRows,
  type LeaderboardLanguage,
  type LeaderboardMetric,
  type LeaderboardPeriod,
  type LeaderboardState,
} from "./core";
import { limitDb } from "../db-limit";

export type LeaderboardRow = {
  rank: number;
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  value: number;
  /** Formatted value, e.g. "3.5 h", "5 problems · 30 min". */
  display: string;
  /** Extra context, e.g. the sprint name. */
  detail?: string;
  isViewer: boolean;
};

type Scored = { value: number; display: string; detail?: string; tiebreak?: number | null };

const SOLVED = ["solved_clean", "solved_hints"] as const;

async function minutesByUser(userIds: string[], since: Date | null): Promise<Map<string, number>> {
  const rows = await db
    .select({ userId: studySessions.userId, minutes: sql<number>`coalesce(sum(${studySessions.minutes}), 0)::int` })
    .from(studySessions)
    .where(and(inArray(studySessions.userId, userIds), since ? gte(studySessions.startedAt, since) : undefined))
    .groupBy(studySessions.userId);
  return new Map(rows.map((r) => [r.userId, r.minutes]));
}

async function solvedByUser(
  userIds: string[],
  since: Date | null,
  language: LeaderboardLanguage | null,
): Promise<Map<string, number>> {
  const lang = language === "cpp" || language === "python" ? language : null;
  const rows = await db
    .select({ userId: attempts.userId, count: sql<number>`count(distinct ${attempts.problemId})::int` })
    .from(attempts)
    .where(
      and(
        inArray(attempts.userId, userIds),
        inArray(attempts.outcome, [...SOLVED]),
        since ? gte(attempts.startedAt, since) : undefined,
        lang ? eq(attempts.language, lang) : undefined,
      ),
    )
    .groupBy(attempts.userId);
  return new Map(rows.map((r) => [r.userId, r.count]));
}

async function scoreUsers(
  userIds: string[],
  { metric, period, language }: { metric: LeaderboardMetric; period: LeaderboardPeriod | null; language: LeaderboardLanguage | null },
  now: Date,
): Promise<Map<string, Scored>> {
  const scores = new Map<string, Scored>();
  const weekStart = period === "week" ? startOfWeekUtc(now) : null;

  switch (metric) {
    case "hours": {
      const minutes = await minutesByUser(userIds, weekStart);
      for (const id of userIds) {
        const m = minutes.get(id) ?? 0;
        scores.set(id, { value: m, display: formatHours(m) });
      }
      break;
    }
    case "solved": {
      const solved = await solvedByUser(userIds, weekStart, language);
      for (const id of userIds) {
        const n = solved.get(id) ?? 0;
        scores.set(id, { value: n, display: `${n} solved` });
      }
      break;
    }
    case "streak": {
      const days = await getActiveDays(userIds, now);
      for (const id of userIds) {
        const { current, longest } = computeStreaks(days.get(id) ?? [], now);
        const n = period === "longest" ? longest : current;
        scores.set(id, { value: n, display: plural(n, "day") });
      }
      break;
    }
    case "patterns": {
      const view: MasteryView = language === "cpp" || language === "python" ? language : "combined";
      const mastery = await computeMasteryForUsers(userIds);
      for (const id of userIds) {
        const n = countMastered(mastery.get(id) ?? [], view);
        scores.set(id, { value: n, display: plural(n, "pattern") });
      }
      break;
    }
    case "sprint": {
      const lang = language === "cpp" || language === "python" ? language : undefined;
      const best = await getBestSprints(userIds, { since: weekStart ?? undefined, language: lang });
      for (const id of userIds) {
        const b = best.get(id);
        if (!b) {
          scores.set(id, { value: 0, display: "No sprint", tiebreak: null });
          continue;
        }
        scores.set(id, {
          value: b.problemsSolved,
          tiebreak: b.minutes,
          display: `${plural(b.problemsSolved, "problem")} · ${b.minutes} min`,
          detail: lang || !b.language ? b.name : `${b.name} · ${LANGUAGES[b.language].displayName}`,
        });
      }
      break;
    }
  }
  return scores;
}

/** Ranked rows for the viewer plus their accepted friends (pending/declined and strangers excluded). */
export async function getLeaderboard(
  viewerId: string,
  options: Partial<Omit<LeaderboardState, "metric">> & { metric: LeaderboardMetric },
  now: Date = new Date(),
): Promise<LeaderboardRow[]> {
  const state = normalizeLeaderboardState(options);
  const friendIds = await getFriendIds(viewerId);
  const userIds = [...new Set([viewerId, ...friendIds])];

  const [people, scores] = await Promise.all([
    limitDb(() =>
      db
        .select({
          userId: profiles.userId,
          username: profiles.username,
          displayName: profiles.displayName,
          avatarUrl: profiles.avatarUrl,
        })
        .from(profiles)
        .where(inArray(profiles.userId, userIds)),
    ),
    scoreUsers(userIds, state, now),
  ]);

  const ranked = rankRows(
    people.map((p) => {
      const s = scores.get(p.userId) ?? { value: 0, display: "0" };
      return { ...p, ...s, isViewer: p.userId === viewerId };
    }),
  );
  return ranked.map((r) => ({
    rank: r.rank,
    userId: r.userId,
    username: r.username,
    displayName: r.displayName,
    avatarUrl: r.avatarUrl,
    value: r.value,
    display: r.display,
    ...(r.detail ? { detail: r.detail } : {}),
    isViewer: r.isViewer,
  }));
}
