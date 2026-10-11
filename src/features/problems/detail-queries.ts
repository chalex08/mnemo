/**
 * Data loaders for /problems/[slug]. Server-only; callers pass the authenticated user's id.
 */
import "server-only";
import { and, asc, desc, eq, inArray, isNotNull, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { attempts, patterns, problemPatterns, problems } from "@/db/schema";
import { LANGUAGE_IDS, type Language } from "@/lib/language";
import { getReviewItem } from "@/lib/srs";
import type { AttemptOutcome, Difficulty } from "@/types";
import { isItemDue, isSolvedOutcome, otherLanguage } from "./attempt-logic";

export type ProblemDetail = {
  id: string;
  slug: string;
  title: string;
  url: string;
  difficulty: Difficulty;
  summary: string;
  patterns: { id: string; slug: string; name: string }[];
};

export type MyAttempt = {
  id: string;
  language: Language;
  outcome: AttemptOutcome;
  startedAt: Date;
  durationSeconds: number;
  isMock: boolean;
  /** Whether insight / notes / code exist; the content itself loads on demand (see getMyAttemptDetail). */
  hasDetails: boolean;
};

export type MyAttemptDetail = {
  id: string;
  language: Language;
  keyInsight: string | null;
  notes: string | null;
  code: string;
};

export type LanguageStatus = {
  language: Language;
  /** Non-mock attempts in this language. */
  attemptCount: number;
  /** Has a clean/hinted non-mock solve in this language. */
  solved: boolean;
  /** Has a review item for this language. */
  scheduled: boolean;
  /** Review item exists and due <= now. */
  due: boolean;
  /** Review item's due date (null if no item). */
  dueAt: Date | null;
};

export type PastInsight = {
  language: Language;
  keyInsight: string;
  startedAt: Date;
  outcome: AttemptOutcome;
};

export type OtherLanguageSolution = {
  language: Language;
  code: string;
  keyInsight: string | null;
  outcome: AttemptOutcome;
  startedAt: Date;
};

/** Problem with its patterns, or null for an unknown slug. */
export async function getProblemBySlug(slug: string): Promise<ProblemDetail | null> {
  const [problem] = await db
    .select({
      id: problems.id,
      slug: problems.slug,
      title: problems.title,
      url: problems.url,
      difficulty: problems.difficulty,
      summary: problems.summary,
    })
    .from(problems)
    .where(eq(problems.slug, slug))
    .limit(1);
  if (!problem) return null;
  const pats = await db
    .select({ id: patterns.id, slug: patterns.slug, name: patterns.name })
    .from(problemPatterns)
    .innerJoin(patterns, eq(patterns.id, problemPatterns.patternId))
    .where(eq(problemPatterns.problemId, problem.id))
    .orderBy(asc(patterns.orderIndex), asc(patterns.name));
  return { ...problem, patterns: pats };
}

/**
 * My attempts for a problem (all languages, including mock), newest first. Key insights, notes and
 * code are deliberately left out so past insights never reach the page before a redo is submitted.
 */
export async function getMyAttempts(userId: string, problemId: string, limit = 50): Promise<MyAttempt[]> {
  return db
    .select({
      id: attempts.id,
      language: attempts.language,
      outcome: attempts.outcome,
      startedAt: attempts.startedAt,
      durationSeconds: attempts.durationSeconds,
      isMock: attempts.isMock,
      hasDetails: sql<boolean>`(coalesce(${attempts.keyInsight}, '') <> '' or coalesce(${attempts.notes}, '') <> '' or ${attempts.code} <> '')`,
    })
    .from(attempts)
    .where(and(eq(attempts.userId, userId), eq(attempts.problemId, problemId)))
    .orderBy(desc(attempts.startedAt))
    .limit(Math.max(1, Math.min(limit, 200)));
}

/** One of my own attempts' insight, notes and code (null if it isn't mine). */
export async function getMyAttemptDetail(userId: string, attemptId: string): Promise<MyAttemptDetail | null> {
  const [row] = await db
    .select({
      id: attempts.id,
      language: attempts.language,
      keyInsight: attempts.keyInsight,
      notes: attempts.notes,
      code: attempts.code,
    })
    .from(attempts)
    .where(and(eq(attempts.id, attemptId), eq(attempts.userId, userId)))
    .limit(1);
  return row ?? null;
}

/**
 * Per-language summary: attempt count / solved from `myAttempts` (pass the full-ish history,
 * e.g. getMyAttempts' 50 newest) plus the problem review item's due state.
 */
export async function getLanguageStatuses(
  userId: string,
  problemId: string,
  myAttempts: Pick<MyAttempt, "language" | "outcome" | "isMock">[],
  now: Date = new Date(),
): Promise<Record<Language, LanguageStatus>> {
  const entries = await Promise.all(
    LANGUAGE_IDS.map(async (language) => {
      const item = await getReviewItem(userId, "problem", problemId, language);
      const mine = myAttempts.filter((a) => a.language === language && !a.isMock);
      const status: LanguageStatus = {
        language,
        attemptCount: mine.length,
        solved: mine.some((a) => isSolvedOutcome(a.outcome)),
        scheduled: !!item,
        due: isItemDue(item, now),
        dueAt: item?.due ?? null,
      };
      return [language, status] as const;
    }),
  );
  return Object.fromEntries(entries) as Record<Language, LanguageStatus>;
}

/** My earlier key insights for the problem (all languages), newest first, excluding `excludeAttemptId`. */
export async function getPastInsights(
  userId: string,
  problemId: string,
  excludeAttemptId?: string,
  limit = 20,
): Promise<PastInsight[]> {
  const rows = await db
    .select({
      language: attempts.language,
      keyInsight: attempts.keyInsight,
      startedAt: attempts.startedAt,
      outcome: attempts.outcome,
    })
    .from(attempts)
    .where(
      and(
        eq(attempts.userId, userId),
        eq(attempts.problemId, problemId),
        isNotNull(attempts.keyInsight),
        ne(attempts.keyInsight, ""),
        excludeAttemptId ? ne(attempts.id, excludeAttemptId) : undefined,
      ),
    )
    .orderBy(desc(attempts.startedAt))
    .limit(limit);
  return rows.map((r) => ({ ...r, keyInsight: r.keyInsight ?? "" }));
}

/** My latest clean/hinted (non-mock) solve of the problem in the language other than `language`. */
export async function getOtherLanguageSolution(
  userId: string,
  problemId: string,
  language: Language,
): Promise<OtherLanguageSolution | null> {
  const other = otherLanguage(language);
  const rows = await db
    .select({
      language: attempts.language,
      code: attempts.code,
      keyInsight: attempts.keyInsight,
      outcome: attempts.outcome,
      startedAt: attempts.startedAt,
    })
    .from(attempts)
    .where(
      and(
        eq(attempts.userId, userId),
        eq(attempts.problemId, problemId),
        eq(attempts.language, other),
        eq(attempts.isMock, false),
        inArray(attempts.outcome, ["solved_clean", "solved_hints"]),
      ),
    )
    .orderBy(desc(attempts.startedAt))
    .limit(1);
  return rows[0] ?? null;
}
