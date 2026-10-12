"use server";
/**
 * Mock-assessment server actions. Each one authenticates via getCurrentUser(), validates its
 * input with zod and only touches the current user's rows.
 */
import { z } from "zod";

import { completeChallengesForAttempt } from "@/features/social/challenges";
import { recordActivity } from "@/lib/activity";
import { getCurrentUser } from "@/lib/auth";
import { getPatternIdsForProblems, postPatternMasteredEvents } from "@/lib/mastery";
import { outcomeToFsrs, recordReview } from "@/lib/srs";
import type { AttemptOutcome } from "@/types";

import {
  clampProblemSeconds,
  formatGuessNote,
  isSolvedOutcome,
  mockConfigSchema,
  mockDurationMinutes,
  OUTCOMES,
  selectMockProblems,
} from "./core";
import {
  claimFinishMock,
  getMockForUser,
  getPatternName,
  getSelectionCandidates,
  insertMock,
  MockError,
  saveMockProblem,
  updateAttemptDebrief,
} from "./queries";

export type ActionResult<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const idSchema = z.uuid();

function fail(err: unknown): { ok: false; error: string } {
  if (err instanceof MockError) return { ok: false, error: err.message };
  if (err instanceof z.ZodError) return { ok: false, error: "Invalid input" };
  throw err;
}

/**
 * Picks problems for the config and creates the mock. The client navigates to `/mock/<id>`.
 * `requested`/`selected` let the UI explain a shortfall; `substitutions` counts difficulty fallbacks.
 */
export async function startMockAction(
  raw: unknown,
): Promise<ActionResult<{ id: string; requested: number; selected: number; substitutions: number }>> {
  const user = await getCurrentUser();
  const parsed = mockConfigSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Invalid mock configuration" };
  const config = parsed.data;

  const candidates = await getSelectionCandidates(user.id, config.language, config.source);
  const selection = selectMockProblems(candidates, { count: config.problemCount, mix: config.mix });
  if (selection.problemIds.length === 0) {
    return {
      ok: false,
      error:
        config.source === "unattempted"
          ? "No unattempted problems left in this language — switch the source to Mix."
          : "There are no problems to choose from yet.",
    };
  }
  const mock = await insertMock(user.id, {
    language: config.language,
    timeLimitMinutes: config.timeLimitMinutes,
    problemIds: selection.problemIds,
  });
  return {
    ok: true,
    id: mock.id,
    requested: config.problemCount,
    selected: selection.problemIds.length,
    substitutions: selection.substitutions,
  };
}

const saveProblemSchema = z.strictObject({
  mockId: idSchema,
  problemId: idSchema,
  outcome: z.enum(OUTCOMES),
  code: z.string().max(50_000),
  durationSeconds: z.number().finite().min(0),
});

/** Saves one problem of an active mock: creates/updates its attempt (is_mock) and the results entry. */
export async function saveMockProblemAction(
  raw: unknown,
): Promise<ActionResult<{ attemptId: string; outcome: AttemptOutcome; durationSeconds: number }>> {
  const user = await getCurrentUser();
  try {
    const input = saveProblemSchema.parse(raw);
    const mock = await getMockForUser(user.id, input.mockId);
    if (!mock) throw new MockError("Mock not found");
    const durationSeconds = clampProblemSeconds(input.durationSeconds, mock.timeLimitMinutes);
    const { attemptId } = await saveMockProblem(user.id, { ...input, durationSeconds });
    return { ok: true, attemptId, outcome: input.outcome, durationSeconds };
  } catch (err) {
    return fail(err);
  }
}

/**
 * Finishes a mock (idempotent): unfinished problems become "failed" attempts, ended_at is set,
 * one problem review per problem is recorded in the mock's language and a mock_completed event
 * is posted. A second call is a no-op returning `alreadyFinished: true`.
 */
export async function finishMockAction(
  mockId: string,
): Promise<ActionResult<{ alreadyFinished: boolean; solved: number; total: number }>> {
  const user = await getCurrentUser();
  try {
    const id = idSchema.parse(mockId);
    const now = new Date();
    const mock = await claimFinishMock(user.id, id, now);
    if (!mock) {
      const existing = await getMockForUser(user.id, id);
      const solved = existing?.results.filter((r) => isSolvedOutcome(r.outcome)).length ?? 0;
      return { ok: true, alreadyFinished: true, solved, total: existing?.problemIds.length ?? 0 };
    }

    for (const problemId of mock.problemIds) {
      const result = mock.results.find((r) => r.problemId === problemId);
      const outcome = result?.outcome ?? "failed";
      await recordReview(
        user.id,
        "problem",
        problemId,
        outcomeToFsrs(outcome),
        (result?.durationSeconds ?? 0) * 1000,
        mock.language,
        now,
      );
    }

    const solved = mock.problemIds.filter((pid) =>
      isSolvedOutcome(mock.results.find((r) => r.problemId === pid)?.outcome),
    ).length;
    await recordActivity(user.id, "mock_completed", {
      mockSessionId: mock.id,
      language: mock.language,
      problemCount: mock.problemIds.length,
      solvedCount: solved,
      durationMinutes: mockDurationMinutes(mock.startedAt, now, mock.timeLimitMinutes),
    });

    // Outcomes are final only now (the finish transaction has committed), so challenges and
    // pattern mastery are settled here rather than per problem.
    for (const r of mock.results) {
      if (r.attemptId) await completeChallengesForAttempt(r.attemptId);
    }
    if (solved > 0) await postPatternMasteredEvents(user.id, await getPatternIdsForProblems(mock.problemIds));
    return { ok: true, alreadyFinished: false, solved, total: mock.problemIds.length };
  } catch (err) {
    return fail(err);
  }
}

const debriefSchema = z.strictObject({
  mockId: idSchema,
  attemptId: idSchema,
  /** null = "Not sure". */
  guessPatternId: idSchema.nullable(),
  keyInsight: z.string().max(4000),
});

/** Saves the debrief prompts for one attempt of one of the user's finished mocks. */
export async function saveDebriefAction(raw: unknown): Promise<ActionResult<{ guess: string | null }>> {
  const user = await getCurrentUser();
  try {
    const input = debriefSchema.parse(raw);
    const mock = await getMockForUser(user.id, input.mockId);
    if (!mock) throw new MockError("Mock not found");
    if (!mock.endedAt) throw new MockError("Finish the mock before the debrief");
    if (!mock.results.some((r) => r.attemptId === input.attemptId)) {
      throw new MockError("Attempt is not part of this mock");
    }
    let guess: string | null = null;
    if (input.guessPatternId) {
      guess = await getPatternName(input.guessPatternId);
      if (!guess) throw new MockError("Unknown pattern");
    }
    const insight = input.keyInsight.trim();
    const updated = await updateAttemptDebrief(user.id, input.attemptId, {
      keyInsight: insight || null,
      notes: formatGuessNote(guess),
    });
    if (!updated) throw new MockError("Attempt not found");
    return { ok: true, guess };
  } catch (err) {
    return fail(err);
  }
}
