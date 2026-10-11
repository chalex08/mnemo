/**
 * Data loader for the /problems list. Server-only.
 * Problems are a small global content set, so filtering/sorting/search happens on the client.
 */
import "server-only";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { attempts, patterns, problemPatterns, problems } from "@/db/schema";
import { LANGUAGE_IDS, type Language } from "@/lib/language";
import { getDueItems } from "@/lib/srs";
import type { Difficulty } from "@/types";
import { computeProblemStatus, type ProblemStatusInfo, type StatusAttempt } from "./status";

export type ProblemListPattern = { slug: string; name: string };

export type ProblemListRow = {
  id: string;
  slug: string;
  title: string;
  difficulty: Difficulty;
  lists: string[];
  patterns: ProblemListPattern[];
  /** Status per language (both languages are always present). */
  status: Record<Language, ProblemStatusInfo>;
};

/** All problems with their patterns and the given user's status in both languages. */
export async function getProblemListRows(userId: string): Promise<ProblemListRow[]> {
  const [problemRows, attemptRows, dueItems] = await Promise.all([
    db
      .select({
        id: problems.id,
        slug: problems.slug,
        title: problems.title,
        difficulty: problems.difficulty,
        lists: problems.lists,
        patternSlug: patterns.slug,
        patternName: patterns.name,
        patternOrder: patterns.orderIndex,
      })
      .from(problems)
      .leftJoin(problemPatterns, eq(problemPatterns.problemId, problems.id))
      .leftJoin(patterns, eq(patterns.id, problemPatterns.patternId))
      .orderBy(asc(problems.title), asc(patterns.orderIndex), asc(patterns.name)),
    db
      .select({
        problemId: attempts.problemId,
        language: attempts.language,
        outcome: attempts.outcome,
        startedAt: attempts.startedAt,
      })
      .from(attempts)
      .where(eq(attempts.userId, userId)),
    getDueItems(userId, { types: ["problem"], limit: 1000 }),
  ]);

  const key = (problemId: string, language: Language) => `${problemId}:${language}`;

  const attemptsByKey = new Map<string, StatusAttempt[]>();
  for (const a of attemptRows) {
    const k = key(a.problemId, a.language);
    const list = attemptsByKey.get(k);
    if (list) list.push(a);
    else attemptsByKey.set(k, [a]);
  }

  const dueKeys = new Set<string>();
  for (const item of dueItems) {
    if (item.itemType === "problem" && item.language) dueKeys.add(key(item.refId, item.language));
  }

  const byId = new Map<string, ProblemListRow>();
  for (const r of problemRows) {
    let row = byId.get(r.id);
    if (!row) {
      row = {
        id: r.id,
        slug: r.slug,
        title: r.title,
        difficulty: r.difficulty,
        lists: r.lists,
        patterns: [],
        status: Object.fromEntries(
          LANGUAGE_IDS.map((lang) => [
            lang,
            computeProblemStatus(attemptsByKey.get(key(r.id, lang)) ?? [], dueKeys.has(key(r.id, lang))),
          ]),
        ) as Record<Language, ProblemStatusInfo>,
      };
      byId.set(r.id, row);
    }
    if (r.patternSlug && r.patternName) row.patterns.push({ slug: r.patternSlug, name: r.patternName });
  }
  return [...byId.values()];
}
