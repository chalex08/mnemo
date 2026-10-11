"use server";
/**
 * Server actions for /problems/[slug]: saving an attempt and opening a friend's solution.
 * Every action authenticates via getCurrentUser() and only ever writes the caller's own rows.
 */
import { and, eq, inArray, isNull, or } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { attempts, challenges, problemPatterns, problems } from "@/db/schema";
import { MISTAKE_CATEGORIES } from "@/features/mistakes/categories";
import { insertMistakeFor } from "@/features/mistakes/insert";
import { recordActivity } from "@/lib/activity";
import { getCurrentUser } from "@/lib/auth";
import { LANGUAGE_IDS, type Language } from "@/lib/language";
import { endStudySession } from "@/lib/sessions";
import { ensureReviewItem, getReviewItem, outcomeToFsrs, recordReview } from "@/lib/srs";
import {
  activityTypeFor,
  ATTEMPT_OUTCOMES,
  CODE_MAX,
  isItemDue,
  isSolvedOutcome,
  KEY_INSIGHT_MAX,
  MAX_DURATION_SECONDS,
  needsRecall,
  NOTES_MAX,
  shouldCompleteChallenge,
} from "./attempt-logic";
import {
  getMyAttemptDetail,
  getOtherLanguageSolution,
  getPastInsights,
  type MyAttemptDetail,
  type OtherLanguageSolution,
  type PastInsight,
} from "./detail-queries";
import { getFriendSolutionCode, getFriendSolutions, type FriendSolution } from "./friends";

const languageSchema = z.enum(LANGUAGE_IDS as [Language, ...Language[]]);

const saveAttemptSchema = z
  .object({
    problemId: z.uuid(),
    language: languageSchema,
    outcome: z.enum(ATTEMPT_OUTCOMES),
    code: z.string().max(CODE_MAX),
    keyInsight: z.string().trim().min(1, "Add a key insight").max(KEY_INSIGHT_MAX),
    notes: z.string().trim().max(NOTES_MAX).optional(),
    durationSeconds: z.int().min(0).max(MAX_DURATION_SECONDS),
    studySessionId: z.uuid().optional(),
    mistake: z
      .object({
        category: z.enum(MISTAKE_CATEGORIES),
        patternId: z.uuid().nullable().optional(),
        note: z.string().trim().max(2000).optional(),
      })
      .optional(),
  })
  .refine((d) => !needsRecall(d.outcome) || d.code.trim().length > 0, {
    message: "Rewrite the solution from memory before saving",
    path: ["code"],
  });

export type SaveAttemptInput = z.input<typeof saveAttemptSchema>;

export type SaveAttemptResult = {
  attemptId: string;
  /** The problem item was due before this attempt (in this language). */
  wasDue: boolean;
  activity: "problem_solved" | "problem_redo" | null;
  completedChallengeIds: string[];
  pastInsights: PastInsight[];
  otherLanguageSolution: OtherLanguageSolution | null;
  friendSolutions: FriendSolution[];
};

/**
 * Saves one attempt for the current user, schedules the problem review (per language),
 * ends the study session, posts feed events, completes matching challenges and optionally
 * logs a mistake tied to the attempt.
 */
export async function saveAttemptAction(raw: unknown): Promise<SaveAttemptResult> {
  const user = await getCurrentUser();
  const input = saveAttemptSchema.parse(raw);

  const [problem] = await db
    .select({ id: problems.id, slug: problems.slug, title: problems.title })
    .from(problems)
    .where(eq(problems.id, input.problemId))
    .limit(1);
  if (!problem) throw new Error("Problem not found");

  const prior = await db
    .select({ outcome: attempts.outcome })
    .from(attempts)
    .where(
      and(
        eq(attempts.userId, user.id),
        eq(attempts.problemId, problem.id),
        eq(attempts.language, input.language),
        eq(attempts.isMock, false),
      ),
    );
  const priorItem = await getReviewItem(user.id, "problem", problem.id, input.language);
  const wasDue = isItemDue(priorItem);

  const now = new Date();
  const [attempt] = await db
    .insert(attempts)
    .values({
      userId: user.id,
      problemId: problem.id,
      language: input.language,
      outcome: input.outcome,
      code: input.code,
      keyInsight: input.keyInsight,
      notes: input.notes ? input.notes : null,
      durationSeconds: input.durationSeconds,
      startedAt: new Date(now.getTime() - input.durationSeconds * 1000),
      isMock: false,
    })
    .returning({ id: attempts.id });

  await ensureReviewItem(user.id, "problem", problem.id, input.language);
  await recordReview(
    user.id,
    "problem",
    problem.id,
    outcomeToFsrs(input.outcome),
    input.durationSeconds * 1000,
    input.language,
  );

  if (input.studySessionId) {
    try {
      await endStudySession(input.studySessionId);
    } catch (err) {
      console.error("endStudySession failed", err);
    }
  }

  const activity = activityTypeFor({ outcome: input.outcome, priorOutcomesInLanguage: prior.map((p) => p.outcome) });
  if (activity) {
    await recordActivity(user.id, activity, {
      attemptId: attempt.id,
      problemId: problem.id,
      slug: problem.slug,
      title: problem.title,
      language: input.language,
      outcome: input.outcome,
      durationSeconds: input.durationSeconds,
    });
  }

  // Challenges to me for this problem that this attempt completes.
  const completedChallengeIds: string[] = [];
  if (isSolvedOutcome(input.outcome)) {
    const open = await db
      .select({
        id: challenges.id,
        fromUserId: challenges.fromUserId,
        status: challenges.status,
        language: challenges.language,
      })
      .from(challenges)
      .where(
        and(
          eq(challenges.toUserId, user.id),
          eq(challenges.problemId, problem.id),
          inArray(challenges.status, ["pending", "accepted"]),
          or(isNull(challenges.language), eq(challenges.language, input.language)),
        ),
      );
    for (const ch of open) {
      if (!shouldCompleteChallenge(ch, { language: input.language, outcome: input.outcome })) continue;
      const updated = await db
        .update(challenges)
        .set({ status: "completed", completedAt: now, completedAttemptId: attempt.id })
        .where(
          and(
            eq(challenges.id, ch.id),
            eq(challenges.toUserId, user.id),
            inArray(challenges.status, ["pending", "accepted"]),
          ),
        )
        .returning({ id: challenges.id });
      if (updated.length === 0) continue; // completed concurrently
      completedChallengeIds.push(ch.id);
      await recordActivity(user.id, "challenge_completed", {
        challengeId: ch.id,
        fromUserId: ch.fromUserId,
        problemId: problem.id,
        slug: problem.slug,
        title: problem.title,
        language: input.language,
        outcome: input.outcome,
        attemptId: attempt.id,
      });
    }
  }

  if (input.mistake) {
    // Only accept a pattern that actually belongs to this problem.
    let patternId: string | null = null;
    if (input.mistake.patternId) {
      const [link] = await db
        .select({ patternId: problemPatterns.patternId })
        .from(problemPatterns)
        .where(and(eq(problemPatterns.problemId, problem.id), eq(problemPatterns.patternId, input.mistake.patternId)))
        .limit(1);
      patternId = link?.patternId ?? null;
    }
    await insertMistakeFor(
      user.id,
      { category: input.mistake.category, note: input.mistake.note ?? "", patternId },
      { attemptId: attempt.id, attemptLanguage: input.language },
    );
  }

  revalidatePath("/problems");
  revalidatePath(`/problems/${problem.slug}`);

  const [pastInsights, otherLanguageSolution, friendSolutions] = await Promise.all([
    getPastInsights(user.id, problem.id, attempt.id),
    getOtherLanguageSolution(user.id, problem.id, input.language),
    getFriendSolutions(user.id, problem.id),
  ]);

  return {
    attemptId: attempt.id,
    wasDue,
    activity,
    completedChallengeIds,
    pastInsights,
    otherLanguageSolution,
    friendSolutions,
  };
}

/**
 * A friend's solution code for the dialog. Re-checks everything server-side: the viewer has
 * attempted this problem, can view the owner's data, the owner shares solutions, and it's a solve.
 */
export async function getFriendSolutionCodeAction(
  attemptId: unknown,
): Promise<{ attemptId: string; language: Language; code: string } | null> {
  const user = await getCurrentUser();
  const id = z.uuid().parse(attemptId);
  return getFriendSolutionCode(user.id, id);
}

/** Insight, notes and code of one of my own attempts, loaded when I expand it in the history. */
export async function getMyAttemptDetailAction(attemptId: unknown): Promise<MyAttemptDetail | null> {
  const user = await getCurrentUser();
  const id = z.uuid().parse(attemptId);
  return getMyAttemptDetail(user.id, id);
}
