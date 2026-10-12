"use server";
/**
 * Session builder actions (feature 8): build a plan and check which of its steps are done.
 */
import { z } from "zod";

import { getCurrentUser } from "@/lib/auth";
import { getUserSettings } from "@/lib/settings";

import { getCompletedStepIds, loadPlannerInput } from "./plan-loader";
import { LANGUAGE_IDS } from "@/lib/language";
import type { PlanLanguage, PlanStep, SessionPlan } from "./plan-types";
import { planSession } from "./planner";
import { getRequestTimeZone } from "./timezone";

const buildInput = z.object({
  minutes: z.number().int().min(1).max(240),
  language: z.enum([...LANGUAGE_IDS, "both"]),
});

export type BuiltPlan = SessionPlan & { createdAt: string; language: PlanLanguage; minutes: number };

export async function buildSessionPlanAction(raw: { minutes: number; language: PlanLanguage }): Promise<BuiltPlan> {
  const user = await getCurrentUser();
  const { minutes, language } = buildInput.parse(raw);
  const [settings, timeZone] = await Promise.all([getUserSettings(user.id), getRequestTimeZone()]);
  const now = new Date();
  const input = await loadPlannerInput(user.id, {
    minutes,
    language,
    preferredLanguage: settings.preferredLanguage,
    newFlashcardsPerDay: settings.newFlashcardsPerDay,
    problemTimerMinutes: settings.problemTimerMinutes,
    timeZone,
    now,
  });
  return { ...planSession(input), createdAt: now.toISOString(), language, minutes };
}

const uuid = z.string().uuid();
const stepSchema = z.object({
  id: z.string().max(200),
  kind: z.enum(["review", "challenge", "new_problem", "recognition_sprint"]),
  language: z.enum(LANGUAGE_IDS).nullable(),
  reviewItemId: uuid.optional(),
  reviewItemIds: z.array(uuid).max(1000).optional(),
  problemId: uuid.optional(),
  challengeId: uuid.optional(),
  count: z.number().int().min(0).max(1000).optional(),
});
const progressInput = z.object({
  since: z.string().datetime(),
  steps: z.array(stepSchema).max(200),
});

/** Ids of the plan's steps that are complete according to the database. */
export async function getPlanProgressAction(raw: { since: string; steps: PlanStep[] }): Promise<string[]> {
  const user = await getCurrentUser();
  const { since, steps } = progressInput.parse({
    since: raw.since,
    steps: raw.steps.map((s) => ({
      id: s.id,
      kind: s.kind,
      language: s.language,
      reviewItemId: s.reviewItemId,
      reviewItemIds: s.reviewItemIds,
      problemId: s.problemId,
      challengeId: s.challengeId,
      count: s.count,
    })),
  });
  return getCompletedStepIds(user.id, steps as PlanStep[], new Date(since));
}
