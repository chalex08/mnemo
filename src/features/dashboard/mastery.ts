/**
 * Pattern mastery for a user — gathers raw signals in a handful of queries and scores them with
 * the pure formula in ./mastery-core.ts (see that file or ./README.md for the formula). Server-only.
 */
import "server-only";
import { count, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { attempts, patterns, problemPatterns, recognitionAttempts, recognitionItems } from "@/db/schema";
import type { Language } from "@/types";
import { buildMastery, RECOGNITION_WINDOW, type MasterySignals } from "./mastery-core";
import { getTemplateCards } from "./srs-read";
import type { MasteryByView, PatternMastery } from "./types";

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

/** Latest attempt per (problem, language) for the user, joined to every pattern the problem is linked to. */
async function loadLatestAttempts(userId: string): Promise<MasterySignals["latestAttempts"]> {
  const latest = db
    .selectDistinctOn([attempts.problemId, attempts.language], {
      problemId: attempts.problemId,
      language: attempts.language,
      outcome: attempts.outcome,
    })
    .from(attempts)
    .where(eq(attempts.userId, userId))
    .orderBy(attempts.problemId, attempts.language, desc(attempts.startedAt), desc(attempts.id))
    .as("latest");
  return db
    .select({
      patternId: problemPatterns.patternId,
      problemId: latest.problemId,
      language: latest.language,
      outcome: latest.outcome,
    })
    .from(latest)
    .innerJoin(problemPatterns, eq(problemPatterns.problemId, latest.problemId));
}

async function loadLinkedProblemCounts(): Promise<MasterySignals["linkedProblemCounts"]> {
  const rows = await db
    .select({ patternId: problemPatterns.patternId, count: count() })
    .from(problemPatterns)
    .groupBy(problemPatterns.patternId);
  return rows.map((r) => ({ patternId: r.patternId, count: Number(r.count) }));
}

/** Correct/total over the user's last RECOGNITION_WINDOW recognition attempts per answer pattern. */
async function loadRecognition(userId: string): Promise<MasterySignals["recognition"]> {
  const ranked = db
    .select({
      patternId: recognitionItems.answerPatternId,
      correct: recognitionAttempts.correct,
      rn: sql<number>`row_number() over (partition by ${recognitionItems.answerPatternId} order by ${recognitionAttempts.createdAt} desc, ${recognitionAttempts.id} desc)`.as(
        "rn",
      ),
    })
    .from(recognitionAttempts)
    .innerJoin(recognitionItems, eq(recognitionItems.id, recognitionAttempts.itemId))
    .where(eq(recognitionAttempts.userId, userId))
    .as("ranked");
  const rows = await db
    .select({
      patternId: ranked.patternId,
      attempts: sql<number>`count(*)::int`,
      correct: sql<number>`(count(*) filter (where ${ranked.correct}))::int`,
    })
    .from(ranked)
    .where(sql`${ranked.rn} <= ${RECOGNITION_WINDOW}`)
    .groupBy(ranked.patternId);
  return rows.map((r) => ({ patternId: r.patternId, attempts: Number(r.attempts), correct: Number(r.correct) }));
}

/** Mastery of every pattern for `userId`, in the cpp, python and combined views. */
export async function computeMasteryByView(userId: string): Promise<MasteryByView> {
  // Two small batches rather than five parallel queries: the page's layout queries run alongside,
  // and going past the DB pool size can hang on the Supabase transaction pooler (CR-R05).
  const [patternRows, cards, latestAttempts] = await Promise.all([
    loadPatterns(),
    getTemplateCards(userId),
    loadLatestAttempts(userId),
  ]);
  const [linkedProblemCounts, recognition] = await Promise.all([loadLinkedProblemCounts(), loadRecognition(userId)]);
  return buildMastery({
    patterns: patternRows,
    templateCards: cards.map((c) => ({
      patternId: c.refId,
      language: c.language,
      state: c.state,
      stability: c.stability,
    })),
    latestAttempts,
    linkedProblemCounts,
    recognition,
  });
}

/**
 * Mastery of every pattern for one view (`language` undefined = combined), sorted by orderIndex then slug.
 *
 * Reusable by profile pages. Does NOT check permissions: callers showing another member's data must
 * check canViewUserData(viewer, owner) first.
 */
export async function computeMastery(userId: string, language?: Language): Promise<PatternMastery[]> {
  const byView = await computeMasteryByView(userId);
  return byView[language ?? "combined"];
}
