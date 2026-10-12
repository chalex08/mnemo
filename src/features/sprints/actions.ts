"use server";
/**
 * Server actions for recognition sprints. Every action authenticates via getCurrentUser(),
 * validates its input with zod and only touches the current user's rows.
 * Answers are never sent before the user answers: start returns ids + summaries only, and
 * submit grades server-side and returns the answer for the reveal.
 */
import { z } from "zod";
import type { ActivityPayloads } from "@/lib/activity";
import { recordActivity } from "@/lib/activity";
import { getCurrentUser } from "@/lib/auth";
import { postPatternMasteredEvents } from "@/lib/mastery";
import { ensureReviewItem, recordReview } from "@/lib/srs";
import type { ReviewRating } from "@/types";
import {
  COMPLEXITY_OPTIONS,
  gradeSprintAnswer,
  percent,
  SPRINT_LENGTHS,
  SPRINT_TIME_LIMITS,
  sprintMinutes,
  sprintName,
  type ComplexityOption,
  type SprintPatternResult,
} from "./core";
import {
  getOwnSprintAttempts,
  getRecognitionAnswer,
  insertRecognitionAttempt,
  patternExists,
  pickSprintItems,
  sprintEventExists,
} from "./queries";
import { getConfusionPairs, type ConfusionPair } from "./stats";

/** Attempts older than this can't be counted towards a sprint being finished. */
const MAX_SPRINT_AGE_MS = 4 * 60 * 60 * 1000;

const startInput = z
  .object({
    length: z.literal([...SPRINT_LENGTHS]),
    scope: z.enum(["all", "patterns", "weakest"]),
    patternIds: z.array(z.uuid()).max(200).default([]),
  })
  .refine((v) => v.scope !== "patterns" || v.patternIds.length > 0, {
    message: "Pick at least one pattern",
    path: ["patternIds"],
  });

export type StartSprintResult = {
  items: Array<{ id: string; summary: string }>;
  /** Requested length; `items.length` may be smaller when fewer items are available. */
  requested: number;
};

/** Picks random recognition items (ids + summaries only) for the chosen scope and length. */
export async function startSprintAction(raw: unknown): Promise<StartSprintResult> {
  const user = await getCurrentUser();
  const input = startInput.parse(raw);
  const items = await pickSprintItems(user.id, input);
  return { items, requested: input.length };
}

const submitInput = z.object({
  itemId: z.uuid(),
  chosenPatternId: z.uuid().nullable(),
  chosenComplexity: z.enum(COMPLEXITY_OPTIONS).nullable(),
  responseMs: z.number().min(0).max(10 * 60 * 1000),
  timeLimitSeconds: z.literal([...SPRINT_TIME_LIMITS]),
});

export type SubmitSprintAnswerResult = {
  attemptId: string;
  correct: boolean;
  patternCorrect: boolean;
  /** null = the answer's complexity isn't in the fixed list, so it wasn't graded. */
  complexityCorrect: boolean | null;
  rating: ReviewRating;
  chosenPatternId: string | null;
  chosenComplexity: ComplexityOption | null;
  answer: {
    patternId: string;
    patternName: string;
    patternSlug: string;
    /** Free text from the content, e.g. "O(n) time, O(1) space". */
    complexityText: string;
    complexity: ComplexityOption | null;
    dataStructure: string;
  };
};

/**
 * Grades one answer, stores a recognition_attempts row, records the FSRS review
 * ("recognition" item) and returns the answer for the reveal.
 */
export async function submitSprintAnswerAction(raw: unknown): Promise<SubmitSprintAnswerResult> {
  const user = await getCurrentUser();
  const input = submitInput.parse(raw);
  const answer = await getRecognitionAnswer(input.itemId);
  if (!answer) throw new Error("Recognition item not found");
  if (
    input.chosenPatternId &&
    input.chosenPatternId !== answer.answerPatternId &&
    !(await patternExists(input.chosenPatternId))
  ) {
    throw new Error("Unknown pattern");
  }
  const responseMs = Math.round(Math.min(input.responseMs, input.timeLimitSeconds * 1000));
  const grade = gradeSprintAnswer({
    answerPatternId: answer.answerPatternId,
    answerComplexityText: answer.answerComplexity,
    chosenPatternId: input.chosenPatternId,
    chosenComplexity: input.chosenComplexity,
    responseMs,
    timeLimitSeconds: input.timeLimitSeconds,
  });

  const attemptId = await insertRecognitionAttempt({
    userId: user.id,
    itemId: answer.id,
    chosenPatternId: input.chosenPatternId,
    chosenComplexity: input.chosenComplexity,
    correct: grade.correct,
    responseMs,
  });
  await ensureReviewItem(user.id, "recognition", answer.id);
  await recordReview(user.id, "recognition", answer.id, grade.rating, responseMs);

  return {
    attemptId,
    correct: grade.correct,
    patternCorrect: grade.patternCorrect,
    complexityCorrect: grade.complexityCorrect,
    rating: grade.rating,
    chosenPatternId: input.chosenPatternId,
    chosenComplexity: input.chosenComplexity,
    answer: {
      patternId: answer.answerPatternId,
      patternName: answer.patternName,
      patternSlug: answer.patternSlug,
      complexityText: answer.answerComplexity,
      complexity: grade.answerComplexity,
      dataStructure: answer.answerDataStructure,
    },
  };
}

const finishInput = z.object({
  attemptIds: z.array(z.uuid()).min(1).max(Math.max(...SPRINT_LENGTHS)),
});

export type FinishSprintResult = {
  correct: number;
  total: number;
  pct: number;
  avgResponseMs: number;
  minutes: number;
  byPattern: SprintPatternResult[];
  /** History-wide confusions (top 10), including this sprint. */
  confusions: ConfusionPair[];
  /** false when this sprint had already been posted (repeated finish). */
  posted: boolean;
};

/**
 * Finishes a sprint: recomputes the score from the user's own attempts (ids returned by submit,
 * created in the last 4h — the client's score is never trusted) and posts one `sprint_completed`
 * event. Idempotent per sprint.
 */
export async function finishSprintAction(raw: unknown): Promise<FinishSprintResult> {
  const user = await getCurrentUser();
  const { attemptIds } = finishInput.parse(raw);
  const rows = await getOwnSprintAttempts(user.id, [...new Set(attemptIds)], new Date(Date.now() - MAX_SPRINT_AGE_MS));
  if (rows.length === 0) throw new Error("No answers to finish this sprint with");

  const total = rows.length;
  const correct = rows.filter((r) => r.correct).length;
  const avgResponseMs = Math.round(rows.reduce((s, r) => s + r.responseMs, 0) / total);
  const first = rows[0];
  const last = rows[rows.length - 1];
  const minutes = sprintMinutes(last.createdAt.getTime() - first.createdAt.getTime() + first.responseMs);

  const byPatternMap = new Map<string, SprintPatternResult>();
  for (const r of rows) {
    const entry = byPatternMap.get(r.patternId) ?? {
      patternId: r.patternId,
      name: r.patternName,
      slug: r.patternSlug,
      attempts: 0,
      correct: 0,
    };
    entry.attempts += 1;
    if (r.correct) entry.correct += 1;
    byPatternMap.set(r.patternId, entry);
  }
  const byPattern = [...byPatternMap.values()].sort(
    (a, b) => a.correct / a.attempts - b.correct / b.attempts || b.attempts - a.attempts || a.name.localeCompare(b.name),
  );

  let posted = false;
  if (!(await sprintEventExists(user.id, first.id))) {
    // Sprints are language-neutral: no language on the event (CR-502).
    const payload: ActivityPayloads["sprint_completed"] = {
      name: sprintName(correct, total),
      problemsSolved: correct,
      minutes,
      language: null,
      kind: "recognition",
      total,
      avgResponseMs,
      firstAttemptId: first.id,
    };
    await recordActivity(user.id, "sprint_completed", payload);
    posted = true;
    // Recognition accuracy is part of pattern mastery.
    await postPatternMasteredEvents(user.id, byPattern.map((p) => p.patternId));
  }

  const confusions = await getConfusionPairs(user.id, { limit: 10 });
  return { correct, total, pct: percent(correct, total), avgResponseMs, minutes, byPattern, confusions, posted };
}
