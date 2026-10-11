"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { LANGUAGE_IDS, type Language } from "@/lib/language";
import { getUserSettings } from "@/lib/settings";
import {
  CHALLENGE_MESSAGE_MAX,
  createChallengeFor,
  getChallengeProblem,
  getChallengeTargets,
  respondToChallengeFor,
  searchProblemsForChallenge,
  type ChallengeProblem,
} from "../challenges";
import type { MemberSummary } from "../friends";

const id = z.uuid();

const sendInput = z.object({
  toUserId: id,
  problemId: id,
  language: z.enum(LANGUAGE_IDS as [Language, ...Language[]]).nullable(),
  message: z.string().trim().max(CHALLENGE_MESSAGE_MAX).optional().nullable(),
});

export type SendChallengeInput = z.input<typeof sendInput>;

function revalidateChallenges() {
  revalidatePath("/challenges");
  revalidatePath("/feed");
}

/** Challenges a friend to a problem. Returns the challenge id and whether it was newly created. */
export async function sendChallenge(raw: SendChallengeInput): Promise<{ challengeId: string; created: boolean }> {
  const user = await getCurrentUser();
  const data = sendInput.parse(raw);
  const { challenge, created } = await createChallengeFor(user.id, data);
  revalidateChallenges();
  return { challengeId: challenge.id, created };
}

/** Accepts or declines a pending challenge addressed to the current user. */
export async function respondToChallenge(challengeId: string, accept: boolean): Promise<{ status: string }> {
  const user = await getCurrentUser();
  const row = await respondToChallengeFor(user.id, id.parse(challengeId), z.boolean().parse(accept));
  revalidateChallenges();
  return { status: row.status };
}

export type ChallengeFormData = {
  friends: MemberSummary[];
  problem: ChallengeProblem | null;
  preferredLanguage: Language;
};

/** Everything the challenge dialog needs: friends, the (optional) problem and the viewer's language. */
export async function getChallengeFormData(problemId?: string | null): Promise<ChallengeFormData> {
  const user = await getCurrentUser();
  const pid = problemId ? id.parse(problemId) : null;
  const [friends, problem, settings] = await Promise.all([
    getChallengeTargets(user.id),
    pid ? getChallengeProblem(pid) : Promise.resolve(null),
    getUserSettings(user.id),
  ]);
  return { friends, problem, preferredLanguage: settings.preferredLanguage };
}

/** Problem search for the "New challenge" picker. */
export async function searchProblems(query: string): Promise<ChallengeProblem[]> {
  await getCurrentUser();
  const q = z.string().max(100).parse(query);
  return searchProblemsForChallenge(q, 20);
}
