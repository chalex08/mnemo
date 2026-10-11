/**
 * Pattern mastery for one or more users, computed from the shared tables. Server-only.
 * Callers must already have checked canViewUserData for every user id they pass.
 *
 * TODO(Stage 2): delegate to the patterns session's `computeMastery` when it's on main.
 */
import "server-only";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { activityEvents, attempts, patterns, problemPatterns, reviewItems } from "@/db/schema";
import type { Language } from "@/lib/language";
import { limitDb } from "./db-limit";
import { scorePattern, type MasteryInputs, type PatternMastery } from "./mastery-core";

export type { PatternMastery, MasteryView } from "./mastery-core";

const SOLVED = ["solved_clean", "solved_hints"] as const;

function emptyInputs(problemCount: number): MasteryInputs {
  return { templateStability: {}, solved: {}, problemCount, templateMasteredEvent: {}, patternMasteredEvent: false };
}

/** Mastery of every pattern (ordered like the patterns page) for each user id. */
export async function computeMasteryForUsers(userIds: string[]): Promise<Map<string, PatternMastery[]>> {
  const result = new Map<string, PatternMastery[]>();
  if (userIds.length === 0) return result;

  const [patternRows, problemCounts, templateRows, solvedRows, eventRows] = await Promise.all([
    limitDb(() =>
      db
        .select({ patternId: patterns.id, slug: patterns.slug, name: patterns.name, category: patterns.category })
        .from(patterns)
        .orderBy(asc(patterns.orderIndex), asc(patterns.name)),
    ),
    limitDb(() =>
      db
        .select({ patternId: problemPatterns.patternId, count: sql<number>`count(*)::int` })
        .from(problemPatterns)
        .groupBy(problemPatterns.patternId),
    ),
    limitDb(() =>
      db
        .select({
          userId: reviewItems.userId,
          patternId: reviewItems.refId,
          language: reviewItems.language,
          stability: reviewItems.stability,
        })
        .from(reviewItems)
        .where(
          and(inArray(reviewItems.userId, userIds), eq(reviewItems.itemType, "template"), sql`${reviewItems.reps} > 0`),
        ),
    ),
    limitDb(() =>
      db
        .select({
          userId: attempts.userId,
          patternId: problemPatterns.patternId,
          language: attempts.language,
          count: sql<number>`count(distinct ${attempts.problemId})::int`,
        })
        .from(attempts)
        .innerJoin(problemPatterns, eq(problemPatterns.problemId, attempts.problemId))
        .where(and(inArray(attempts.userId, userIds), inArray(attempts.outcome, [...SOLVED])))
        .groupBy(attempts.userId, problemPatterns.patternId, attempts.language),
    ),
    limitDb(() =>
      db
        .select({ userId: activityEvents.userId, type: activityEvents.type, payload: activityEvents.payload })
        .from(activityEvents)
        .where(
          and(
            inArray(activityEvents.userId, userIds),
            inArray(activityEvents.type, ["template_mastered", "pattern_mastered"]),
          ),
        ),
    ),
  ]);

  const counts = new Map(problemCounts.map((r) => [r.patternId, r.count]));
  const inputs = new Map<string, Map<string, MasteryInputs>>();
  const get = (userId: string, patternId: string) => {
    let byPattern = inputs.get(userId);
    if (!byPattern) inputs.set(userId, (byPattern = new Map()));
    let entry = byPattern.get(patternId);
    if (!entry) byPattern.set(patternId, (entry = emptyInputs(counts.get(patternId) ?? 0)));
    return entry;
  };

  for (const r of templateRows) {
    if (r.language) get(r.userId, r.patternId).templateStability[r.language] = r.stability;
  }
  for (const r of solvedRows) get(r.userId, r.patternId).solved[r.language] = r.count;
  for (const r of eventRows) {
    const patternId = typeof r.payload.patternId === "string" ? r.payload.patternId : null;
    if (!patternId) continue;
    if (r.type === "pattern_mastered") get(r.userId, patternId).patternMasteredEvent = true;
    else if (r.payload.language === "cpp" || r.payload.language === "python") {
      get(r.userId, patternId).templateMasteredEvent[r.payload.language as Language] = true;
    }
  }

  for (const userId of userIds) {
    const byPattern = inputs.get(userId);
    result.set(
      userId,
      patternRows.map((p) => scorePattern(p, byPattern?.get(p.patternId) ?? emptyInputs(counts.get(p.patternId) ?? 0))),
    );
  }
  return result;
}

/** Documented single-user signature (matches the planned Stage 2 helper). */
export async function computeMastery(userId: string): Promise<PatternMastery[]> {
  return (await computeMasteryForUsers([userId])).get(userId) ?? [];
}
