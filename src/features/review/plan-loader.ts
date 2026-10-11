/**
 * Server side of the session builder (feature 8): gathers the planner input from the database
 * and reports which steps of a plan are complete. The planning itself is the pure planSession().
 */
import "server-only";
import { and, asc, eq, gte, inArray, sql } from "drizzle-orm";

import { db } from "@/db";
import { attempts, challenges, patterns, problemPatterns, problems, profiles, recognitionAttempts, recognitionItems } from "@/db/schema";
import { computeMasteryByView } from "@/features/dashboard/mastery";
import { getDueItems } from "@/lib/srs";
import { startOfDay } from "@/lib/srs/core";
import type { Language } from "@/types";

import type { PlanLanguage, PlannerDueItem, PlannerInput, PlannerPattern, PlanStep } from "./plan-types";
import { problemHref, templateHref } from "./planner";
import { countNewFlashcardsIntroducedSince, getItemsReviewedSince } from "./srs-read";

const DUE_LIMIT = 300;

type LoadOptions = {
  minutes: number;
  language: PlanLanguage;
  preferredLanguage: Language;
  newFlashcardsPerDay: number;
  problemTimerMinutes: number;
  /** IANA zone for the daily new-flashcard cap. */
  timeZone: string;
  now?: Date;
};

/** Due items now, hydrated with titles/links, oldest first. New flashcards capped per day. */
async function loadDueItems(userId: string, opts: LoadOptions): Promise<PlannerDueItem[]> {
  const now = opts.now ?? new Date();
  const [due, newSeenToday] = await Promise.all([
    getDueItems(userId, { limit: DUE_LIMIT, language: opts.language === "both" ? undefined : opts.language, now }),
    countNewFlashcardsIntroducedSince(userId, startOfDay(now, opts.timeZone)),
  ]);
  const newCap = Math.max(0, opts.newFlashcardsPerDay - newSeenToday);
  const patternIds = due.filter((d) => d.itemType === "template").map((d) => d.refId);
  const problemIds = due.filter((d) => d.itemType === "problem").map((d) => d.refId);
  const [patternRows, problemRows] = await Promise.all([
    patternIds.length
      ? db.select({ id: patterns.id, slug: patterns.slug, name: patterns.name }).from(patterns).where(inArray(patterns.id, patternIds))
      : [],
    problemIds.length
      ? db.select({ id: problems.id, slug: problems.slug, title: problems.title }).from(problems).where(inArray(problems.id, problemIds))
      : [],
  ]);
  const patternById = new Map(patternRows.map((p) => [p.id, p]));
  const problemById = new Map(problemRows.map((p) => [p.id, p]));

  let newCards = 0;
  const items: PlannerDueItem[] = [];
  for (const d of due) {
    const base = { reviewItemId: d.id, itemType: d.itemType, refId: d.refId, language: d.language, due: d.due };
    if (d.itemType === "template") {
      const p = patternById.get(d.refId);
      if (!p || !d.language) continue;
      items.push({ ...base, title: `${p.name} template`, href: templateHref(p.slug, d.language) });
    } else if (d.itemType === "problem") {
      const p = problemById.get(d.refId);
      if (!p || !d.language) continue;
      items.push({ ...base, title: p.title, href: problemHref(p.slug, d.language) });
    } else if (d.itemType === "flashcard") {
      if (d.state === 0 && ++newCards > newCap) continue;
      items.push({ ...base, title: "Flashcard", href: null });
    } else {
      items.push({ ...base, title: "Recognition", href: null });
    }
  }
  return items;
}

async function loadChallenges(userId: string): Promise<PlannerInput["challenges"]> {
  const rows = await db
    .select({
      challengeId: challenges.id,
      problemId: challenges.problemId,
      language: challenges.language,
      createdAt: challenges.createdAt,
      slug: problems.slug,
      title: problems.title,
      fromDisplayName: profiles.displayName,
    })
    .from(challenges)
    .innerJoin(problems, eq(problems.id, challenges.problemId))
    .innerJoin(profiles, eq(profiles.userId, challenges.fromUserId))
    .where(and(eq(challenges.toUserId, userId), eq(challenges.status, "accepted")))
    .orderBy(asc(challenges.createdAt))
    .limit(20);
  return rows;
}

async function loadPatterns(userId: string): Promise<PlannerPattern[]> {
  const mastery = await computeMasteryByView(userId);
  const [linked, attempted] = await Promise.all([
    db
      .select({
        patternId: problemPatterns.patternId,
        problemId: problems.id,
        slug: problems.slug,
        title: problems.title,
        difficulty: problems.difficulty,
      })
      .from(problemPatterns)
      .innerJoin(problems, eq(problems.id, problemPatterns.problemId)),
    db
      .selectDistinct({ problemId: attempts.problemId, language: attempts.language })
      .from(attempts)
      .where(eq(attempts.userId, userId)),
  ]);

  const attemptedBy = new Map<string, Language[]>();
  for (const a of attempted) attemptedBy.set(a.problemId, [...(attemptedBy.get(a.problemId) ?? []), a.language]);
  const problemsByPattern = new Map<string, PlannerPattern["problems"]>();
  for (const l of linked) {
    const list = problemsByPattern.get(l.patternId) ?? [];
    list.push({
      problemId: l.problemId,
      slug: l.slug,
      title: l.title,
      difficulty: l.difficulty,
      attemptedLanguages: attemptedBy.get(l.problemId) ?? [],
    });
    problemsByPattern.set(l.patternId, list);
  }
  const pythonById = new Map(mastery.python.map((m) => [m.patternId, m]));
  return mastery.cpp.map((cpp) => {
    const py = pythonById.get(cpp.patternId);
    return {
      patternId: cpp.patternId,
      slug: cpp.slug,
      name: cpp.name,
      orderIndex: cpp.orderIndex,
      mastery: { cpp: cpp.score, python: py?.score ?? 0 },
      mastered: { cpp: cpp.mastered, python: py?.mastered ?? false },
      problems: problemsByPattern.get(cpp.patternId) ?? [],
    };
  });
}

/** Builds the full planner input for the user. */
export async function loadPlannerInput(userId: string, opts: LoadOptions): Promise<PlannerInput> {
  // Batched so one request stays within the DB pool (see CR-R05).
  const patternRows = await loadPatterns(userId);
  const [due, challengeRows, [pool]] = await Promise.all([
    loadDueItems(userId, opts),
    loadChallenges(userId),
    db.select({ n: sql<number>`count(*)::int` }).from(recognitionItems),
  ]);
  return {
    minutes: opts.minutes,
    language: opts.language,
    preferredLanguage: opts.preferredLanguage,
    due,
    challenges: challengeRows,
    patterns: patternRows,
    recognitionPoolSize: pool?.n ?? 0,
    newProblemSeconds: opts.problemTimerMinutes * 60,
  };
}

/**
 * Ids of plan steps that the database shows as done since `since` (when the plan was built):
 * reviews with a review log, challenges completed (or attempted), new problems attempted in the
 * step's language, and sprints with at least `count` recognition attempts.
 */
export async function getCompletedStepIds(userId: string, steps: PlanStep[], since: Date): Promise<string[]> {
  const problemIds = steps.flatMap((s) => (s.problemId ? [s.problemId] : []));
  const challengeIds = steps.flatMap((s) => (s.challengeId ? [s.challengeId] : []));
  const needsSprint = steps.some((s) => s.kind === "recognition_sprint");

  const [reviewed, attemptRows, challengeRows, sprintRows] = await Promise.all([
    steps.some((s) => s.kind === "review") ? getItemsReviewedSince(userId, since) : [],
    problemIds.length
      ? db
          .selectDistinct({ problemId: attempts.problemId, language: attempts.language })
          .from(attempts)
          .where(and(eq(attempts.userId, userId), inArray(attempts.problemId, problemIds), gte(attempts.startedAt, since)))
      : [],
    challengeIds.length
      ? db
          .select({ id: challenges.id })
          .from(challenges)
          .where(and(eq(challenges.toUserId, userId), inArray(challenges.id, challengeIds), eq(challenges.status, "completed")))
      : [],
    needsSprint
      ? db
          .select({ n: sql<number>`count(*)::int` })
          .from(recognitionAttempts)
          .where(and(eq(recognitionAttempts.userId, userId), gte(recognitionAttempts.createdAt, since)))
      : [],
  ]);

  const reviewedIds = new Set(reviewed.map((r) => r.id));
  const attemptedKeys = new Set(attemptRows.map((a) => `${a.problemId}:${a.language}`));
  const attemptedProblems = new Set(attemptRows.map((a) => a.problemId));
  const completedChallenges = new Set(challengeRows.map((c) => c.id));
  // Recognition reviews done inline also create attempts; count the due-review ones out of the sprint.
  const recognitionReviewStep = steps.find((s) => s.id === "review:recognition");
  const sprintAttempts = Math.max(0, (sprintRows[0]?.n ?? 0) - (recognitionReviewStep?.count ?? 0));

  return steps
    .filter((s) => {
      switch (s.kind) {
        case "review": {
          const ids = s.reviewItemIds ?? (s.reviewItemId ? [s.reviewItemId] : []);
          return ids.length > 0 && ids.every((id) => reviewedIds.has(id));
        }
        case "challenge":
          return (
            (s.challengeId !== undefined && completedChallenges.has(s.challengeId)) ||
            (s.problemId !== undefined && attemptedProblems.has(s.problemId))
          );
        case "new_problem":
          return s.problemId !== undefined && attemptedKeys.has(`${s.problemId}:${s.language}`);
        case "recognition_sprint":
          return sprintAttempts >= (s.count ?? 1);
      }
    })
    .map((s) => s.id);
}
