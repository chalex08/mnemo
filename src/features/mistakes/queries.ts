/**
 * Mistake list queries (server-only). Always pass the authenticated user's id.
 */
import "server-only";
import { and, asc, desc, eq, isNull, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { attempts, mistakes, patterns, problems } from "@/db/schema";
import type { Language } from "@/lib/language";
import type { MistakeCategory } from "@/types";
import { MISTAKES_PAGE_SIZE, type MistakeFilters } from "./filters";

export type MistakeListItem = {
  id: string;
  category: MistakeCategory;
  language: Language | null;
  note: string;
  createdAt: Date;
  pattern: { slug: string; name: string } | null;
  problem: { slug: string; title: string } | null;
};

export type MistakeListPage = {
  items: MistakeListItem[];
  page: number;
  hasPrev: boolean;
  hasNext: boolean;
};

/** The user's mistakes, newest first, filtered and paginated in SQL (fetches one extra row to detect a next page). */
export async function listMistakes(
  userId: string,
  filters: MistakeFilters,
  pageSize: number = MISTAKES_PAGE_SIZE,
): Promise<MistakeListPage> {
  const conditions: SQL[] = [eq(mistakes.userId, userId)];
  if (filters.category) conditions.push(eq(mistakes.category, filters.category));
  if (filters.language === "none") conditions.push(isNull(mistakes.language));
  else if (filters.language) conditions.push(eq(mistakes.language, filters.language));
  if (filters.pattern) conditions.push(eq(patterns.slug, filters.pattern));

  const page = Math.max(1, filters.page);
  const rows = await db
    .select({
      id: mistakes.id,
      category: mistakes.category,
      language: mistakes.language,
      note: mistakes.note,
      createdAt: mistakes.createdAt,
      patternSlug: patterns.slug,
      patternName: patterns.name,
      problemSlug: problems.slug,
      problemTitle: problems.title,
    })
    .from(mistakes)
    .leftJoin(patterns, eq(patterns.id, mistakes.patternId))
    // Scope the attempt join by owner too, so a foreign attempt id could never leak a title.
    .leftJoin(attempts, and(eq(attempts.id, mistakes.attemptId), eq(attempts.userId, userId)))
    .leftJoin(problems, eq(problems.id, attempts.problemId))
    .where(and(...conditions))
    .orderBy(desc(mistakes.createdAt), desc(mistakes.id))
    .limit(pageSize + 1)
    .offset((page - 1) * pageSize);

  const hasNext = rows.length > pageSize;
  return {
    items: rows.slice(0, pageSize).map((r) => ({
      id: r.id,
      category: r.category,
      language: r.language,
      note: r.note,
      createdAt: r.createdAt,
      pattern: r.patternSlug && r.patternName ? { slug: r.patternSlug, name: r.patternName } : null,
      problem: r.problemSlug && r.problemTitle ? { slug: r.problemSlug, title: r.problemTitle } : null,
    })),
    page,
    hasPrev: page > 1,
    hasNext,
  };
}

export type PatternOption = { id: string; slug: string; name: string };

/** All patterns (global content) for the log form and filter, in curriculum order. */
export async function getPatternOptions(): Promise<PatternOption[]> {
  return db
    .select({ id: patterns.id, slug: patterns.slug, name: patterns.name })
    .from(patterns)
    .orderBy(asc(patterns.orderIndex), asc(patterns.name));
}
