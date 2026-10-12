import "server-only";
import { and, asc, count, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { attempts, patterns, problemPatterns, problems, profiles, templateDrills } from "@/db/schema";
import { LANGUAGE_IDS, byLanguage } from "@/lib/language";
import { computeMasteryByView, computeMasteryByViewForUsers } from "@/lib/mastery";
import { getFriendIds } from "@/lib/social";
import { getReviewItems } from "@/lib/srs";
import type { AttemptOutcome, Difficulty, DrillRating, Language, Pattern, ReviewItem } from "@/types";
import { masteryLevel, type MasteryLevel } from "./mastery";


/** Template mastery level per language (the template pills). */
export type LanguageMastery = Record<Language, MasteryLevel>;

/** Pattern mastery per language from @/lib/mastery (score 0–100, mastered at >= 80). */
export type PatternScore = Record<Language, { score: number; mastered: boolean; started: boolean }>;

export type PatternListItem = {
  id: string;
  slug: string;
  name: string;
  category: string;
  summary: string;
  problemCount: number;
  /** Template card level per language. */
  mastery: LanguageMastery;
  /** Pattern mastery per language. */
  pattern: PatternScore;
};

const noMastery = (): LanguageMastery => byLanguage(() => "none");

function masteryByPattern(items: ReviewItem[]) {
  const map = new Map<string, LanguageMastery>();
  for (const item of items) {
    if (!item.language) continue;
    const entry = map.get(item.refId) ?? noMastery();
    entry[item.language] = masteryLevel(item);
    map.set(item.refId, entry);
  }
  return map;
}

function getTemplateItems(userId: string, patternIds?: string[]) {
  return getReviewItems(userId, { types: ["template"], refIds: patternIds });
}

/** Every pattern in learning order with problem counts and the user's mastery per language. */
export async function listPatternsWithProgress(userId: string): Promise<PatternListItem[]> {
  const [rows, counts, items, byView] = await Promise.all([
    db
      .select({
        id: patterns.id,
        slug: patterns.slug,
        name: patterns.name,
        category: patterns.category,
        summary: patterns.summary,
      })
      .from(patterns)
      .orderBy(asc(patterns.orderIndex), asc(patterns.name)),
    db
      .select({ patternId: problemPatterns.patternId, n: count() })
      .from(problemPatterns)
      .groupBy(problemPatterns.patternId),
    getTemplateItems(userId),
    computeMasteryByView(userId),
  ]);
  const countMap = new Map(counts.map((c) => [c.patternId, c.n]));
  const mastery = masteryByPattern(items);
  const scoreOf = (language: Language, patternId: string) => {
    const m = byView[language].find((x) => x.patternId === patternId);
    return { score: m?.score ?? 0, mastered: m?.mastered ?? false, started: m?.started ?? false };
  };
  return rows.map((r) => ({
    ...r,
    problemCount: countMap.get(r.id) ?? 0,
    mastery: mastery.get(r.id) ?? noMastery(),
    pattern: byLanguage((l) => scoreOf(l, r.id)),
  }));
}

export async function getPatternBySlug(slug: string): Promise<Pattern | null> {
  const [row] = await db.select().from(patterns).where(eq(patterns.slug, slug)).limit(1);
  return row ?? null;
}

/** The user's mastery per language for one pattern. */
export async function getPatternMastery(userId: string, patternId: string): Promise<LanguageMastery> {
  const items = await getTemplateItems(userId, [patternId]);
  return masteryByPattern(items).get(patternId) ?? noMastery();
}

export type LatestOutcome = { outcome: AttemptOutcome; startedAt: Date };

export type LinkedProblem = {
  id: string;
  slug: string;
  title: string;
  difficulty: Difficulty;
  latest: Partial<Record<Language, LatestOutcome>>;
};

const DIFFICULTY_ORDER: Record<Difficulty, number> = { easy: 0, medium: 1, hard: 2 };

/** Problems linked to a pattern, with the user's latest attempt outcome per language. */
export async function getLinkedProblems(userId: string, patternId: string): Promise<LinkedProblem[]> {
  const rows = await db
    .select({ id: problems.id, slug: problems.slug, title: problems.title, difficulty: problems.difficulty })
    .from(problemPatterns)
    .innerJoin(problems, eq(problems.id, problemPatterns.problemId))
    .where(eq(problemPatterns.patternId, patternId));
  if (rows.length === 0) return [];

  const latest = await db
    .selectDistinctOn([attempts.problemId, attempts.language], {
      problemId: attempts.problemId,
      language: attempts.language,
      outcome: attempts.outcome,
      startedAt: attempts.startedAt,
    })
    .from(attempts)
    .where(
      and(
        eq(attempts.userId, userId),
        inArray(
          attempts.problemId,
          rows.map((r) => r.id),
        ),
      ),
    )
    .orderBy(attempts.problemId, attempts.language, desc(attempts.startedAt));

  const byProblem = new Map<string, Partial<Record<Language, LatestOutcome>>>();
  for (const a of latest) {
    const entry = byProblem.get(a.problemId) ?? {};
    entry[a.language] = { outcome: a.outcome, startedAt: a.startedAt };
    byProblem.set(a.problemId, entry);
  }
  return rows
    .map((r) => ({ ...r, latest: byProblem.get(r.id) ?? {} }))
    .sort((a, b) => DIFFICULTY_ORDER[a.difficulty] - DIFFICULTY_ORDER[b.difficulty] || a.title.localeCompare(b.title));
}

export type FriendMastery = {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  languages: Language[];
};

/**
 * Accepted friends of `userId` who have mastered the pattern (@/lib/mastery) in at least one
 * language, with those languages. Only friends are considered (getFriendIds), which is exactly
 * the set canViewUserData allows.
 */
export async function getFriendsWhoMastered(userId: string, patternId: string): Promise<FriendMastery[]> {
  const friendIds = await getFriendIds(userId);
  const mastery = await computeMasteryByViewForUsers(friendIds);
  const languages = new Map<string, Language[]>();
  for (const [friendId, byView] of mastery) {
    const langs = LANGUAGE_IDS.filter(
      (l) => byView[l].find((m) => m.patternId === patternId)?.mastered,
    );
    if (langs.length > 0) languages.set(friendId, [...langs]);
  }
  if (languages.size === 0) return [];
  const people = await db
    .select({
      userId: profiles.userId,
      username: profiles.username,
      displayName: profiles.displayName,
      avatarUrl: profiles.avatarUrl,
    })
    .from(profiles)
    .where(inArray(profiles.userId, [...languages.keys()]))
    .orderBy(asc(profiles.displayName));
  return people.map((p) => ({ ...p, languages: languages.get(p.userId) ?? [] }));
}

export type DrillHistoryRow = {
  id: string;
  language: Language;
  rating: DrillRating;
  durationSeconds: number;
  createdAt: Date;
};

export const DRILL_HISTORY_PAGE_SIZE = 10;

/** One page of the user's drills for a pattern, newest first. */
export async function getDrillHistory(
  userId: string,
  patternId: string,
  opts: { language?: Language; page?: number } = {},
): Promise<{ rows: DrillHistoryRow[]; hasMore: boolean }> {
  const page = Math.max(1, Math.floor(opts.page ?? 1));
  const rows = await db
    .select({
      id: templateDrills.id,
      language: templateDrills.language,
      rating: templateDrills.rating,
      durationSeconds: templateDrills.durationSeconds,
      createdAt: templateDrills.createdAt,
    })
    .from(templateDrills)
    .where(
      and(
        eq(templateDrills.userId, userId),
        eq(templateDrills.patternId, patternId),
        opts.language ? eq(templateDrills.language, opts.language) : undefined,
      ),
    )
    .orderBy(desc(templateDrills.createdAt))
    .limit(DRILL_HISTORY_PAGE_SIZE + 1)
    .offset((page - 1) * DRILL_HISTORY_PAGE_SIZE);
  return { rows: rows.slice(0, DRILL_HISTORY_PAGE_SIZE), hasMore: rows.length > DRILL_HISTORY_PAGE_SIZE };
}
