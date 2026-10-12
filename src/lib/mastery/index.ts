/**
 * Pattern mastery for one or more users: gathers the raw signals in five queries (whatever the
 * number of users) and scores them with the pure formula in ./core.ts. Server-only.
 *
 * Does NOT check permissions: callers showing another member's data must check
 * canViewUserData(viewer, owner) first.
 *
 * @example
 *   const byView = await computeMasteryByView(user.id);          // { cpp, python, combined }
 *   const mastered = countMastered(byView.combined);
 *   const many = await computeMasteryByViewForUsers([a, b, c]);  // Map<userId, MasteryByView>
 */
import "server-only";
import { and, count, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { attempts, patterns, problemPatterns, recognitionAttempts, recognitionItems } from "@/db/schema";
import { recordActivityOnce } from "@/lib/activity";
import { getReviewItems } from "@/lib/srs";
import type { Language } from "@/types";
import { buildMastery, RECOGNITION_WINDOW, type MasteryByView, type MasterySignals, type PatternMastery } from "./core";

export * from "./core";

type PerUser<T> = Map<string, T[]>;

function groupByUser<T extends { userId: string }>(rows: T[]): PerUser<Omit<T, "userId">> {
  const map: PerUser<Omit<T, "userId">> = new Map();
  for (const { userId, ...rest } of rows) {
    const list = map.get(userId);
    if (list) list.push(rest);
    else map.set(userId, [rest]);
  }
  return map;
}

async function loadPatterns(): Promise<MasterySignals["patterns"]> {
  return db
    .select({
      id: patterns.id,
      slug: patterns.slug,
      name: patterns.name,
      category: patterns.category,
      orderIndex: patterns.orderIndex,
    })
    .from(patterns);
}

async function loadTemplateCards(userIds: string[]) {
  const items = await getReviewItems(userIds, { types: ["template"] });
  // language is never null for templates (DB check constraint).
  return groupByUser(
    items.flatMap((c) =>
      c.language
        ? [
            {
              userId: c.userId,
              patternId: c.refId,
              language: c.language,
              state: c.state,
              stability: c.stability,
              scheduledDays: c.scheduledDays,
            },
          ]
        : [],
    ),
  );
}

/** Latest attempt per (user, problem, language), joined to every pattern the problem is linked to. */
async function loadLatestAttempts(userIds: string[]) {
  const latest = db
    .selectDistinctOn([attempts.userId, attempts.problemId, attempts.language], {
      userId: attempts.userId,
      problemId: attempts.problemId,
      language: attempts.language,
      outcome: attempts.outcome,
    })
    .from(attempts)
    .where(inArray(attempts.userId, userIds))
    .orderBy(attempts.userId, attempts.problemId, attempts.language, desc(attempts.startedAt), desc(attempts.id))
    .as("latest");
  const rows = await db
    .select({
      userId: latest.userId,
      patternId: problemPatterns.patternId,
      problemId: latest.problemId,
      language: latest.language,
      outcome: latest.outcome,
    })
    .from(latest)
    .innerJoin(problemPatterns, eq(problemPatterns.problemId, latest.problemId));
  return groupByUser(rows);
}

async function loadLinkedProblemCounts(): Promise<MasterySignals["linkedProblemCounts"]> {
  const rows = await db
    .select({ patternId: problemPatterns.patternId, count: count() })
    .from(problemPatterns)
    .groupBy(problemPatterns.patternId);
  return rows.map((r) => ({ patternId: r.patternId, count: Number(r.count) }));
}

/** Correct/total over each user's last RECOGNITION_WINDOW recognition attempts per answer pattern. */
async function loadRecognition(userIds: string[]) {
  const ranked = db
    .select({
      userId: recognitionAttempts.userId,
      patternId: recognitionItems.answerPatternId,
      correct: recognitionAttempts.correct,
      rn: sql<number>`row_number() over (partition by ${recognitionAttempts.userId}, ${recognitionItems.answerPatternId} order by ${recognitionAttempts.createdAt} desc, ${recognitionAttempts.id} desc)`.as(
        "rn",
      ),
    })
    .from(recognitionAttempts)
    .innerJoin(recognitionItems, eq(recognitionItems.id, recognitionAttempts.itemId))
    .where(inArray(recognitionAttempts.userId, userIds))
    .as("ranked");
  const rows = await db
    .select({
      userId: ranked.userId,
      patternId: ranked.patternId,
      attempts: sql<number>`count(*)::int`,
      correct: sql<number>`(count(*) filter (where ${ranked.correct}))::int`,
    })
    .from(ranked)
    .where(sql`${ranked.rn} <= ${RECOGNITION_WINDOW}`)
    .groupBy(ranked.userId, ranked.patternId);
  return groupByUser(
    rows.map((r) => ({ ...r, attempts: Number(r.attempts), correct: Number(r.correct) })),
  );
}

/** Mastery of every pattern, in the cpp, python and combined views, for each of `userIds`. */
export async function computeMasteryByViewForUsers(userIds: readonly string[]): Promise<Map<string, MasteryByView>> {
  const ids = [...new Set(userIds)];
  const result = new Map<string, MasteryByView>();
  if (ids.length === 0) return result;
  const [patternRows, cards, latestAttempts, linkedProblemCounts, recognition] = await Promise.all([
    loadPatterns(),
    loadTemplateCards(ids),
    loadLatestAttempts(ids),
    loadLinkedProblemCounts(),
    loadRecognition(ids),
  ]);
  for (const id of ids) {
    result.set(
      id,
      buildMastery({
        patterns: patternRows,
        templateCards: cards.get(id) ?? [],
        latestAttempts: latestAttempts.get(id) ?? [],
        linkedProblemCounts,
        recognition: recognition.get(id) ?? [],
      }),
    );
  }
  return result;
}

/** Mastery of every pattern for `userId`, in the cpp, python and combined views. */
export async function computeMasteryByView(userId: string): Promise<MasteryByView> {
  return (await computeMasteryByViewForUsers([userId])).get(userId)!;
}

/**
 * Mastery of every pattern for one view (`language` undefined = combined), sorted by orderIndex then slug.
 */
export async function computeMastery(userId: string, language?: Language): Promise<PatternMastery[]> {
  const byView = await computeMasteryByView(userId);
  return byView[language ?? "combined"];
}

/**
 * Posts `pattern_mastered` for every pattern in `patternIds` that the user has now mastered (in the
 * combined view, i.e. in at least one language). Each pattern is posted at most once ever (unique
 * index), so this is safe to call after any practice that can raise mastery: drills, problem
 * attempts, mock finishes and sprints. Returns the ids that were newly posted.
 */
export async function postPatternMasteredEvents(userId: string, patternIds: readonly string[]): Promise<string[]> {
  if (patternIds.length === 0) return [];
  const wanted = new Set(patternIds);
  const mastery = await computeMasteryByView(userId);
  const posted: string[] = [];
  for (const p of mastery.combined) {
    if (!wanted.has(p.patternId) || !p.mastered) continue;
    const event = await recordActivityOnce(userId, "pattern_mastered", {
      patternId: p.patternId,
      slug: p.slug,
      name: p.name,
    });
    if (event) posted.push(p.patternId);
  }
  return posted;
}

/** Pattern ids linked to the given problems (for postPatternMasteredEvents after an attempt). */
export async function getPatternIdsForProblems(problemIds: readonly string[]): Promise<string[]> {
  if (problemIds.length === 0) return [];
  const rows = await db
    .selectDistinct({ patternId: problemPatterns.patternId })
    .from(problemPatterns)
    .where(and(inArray(problemPatterns.problemId, [...problemIds])));
  return rows.map((r) => r.patternId);
}
