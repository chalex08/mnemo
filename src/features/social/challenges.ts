/**
 * Friend challenges ("solve this problem"). Server-only.
 *
 * Lifecycle:
 *   send --> pending --accept--> accepted --qualifying solve--> completed
 *                    --decline-> declined
 *
 * A challenge is completed by the recipient's first solved attempt (solved_clean / solved_hints)
 * on the problem, in the challenge language (or any language when it is null), started at or
 * after the challenge was ACCEPTED (`accepted_at`). Only `completeChallengesForAttempt(attemptId)`
 * completes challenges, race-safe through a conditional `status = 'accepted'` update. Every
 * attempt-saving flow calls it: the problem attempt action and the mock finish (once per mock
 * attempt).
 *
 * Functions take the acting user's id explicitly; the server actions in ./actions/challenges.ts
 * pass `getCurrentUser().id`, never an id from the client.
 */
import "server-only";
import { and, asc, desc, eq, ilike, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { attempts, challenges, problems, profiles } from "@/db/schema";
import { recordActivity } from "@/lib/activity";
import { areFriends } from "@/lib/social";
import type { AttemptOutcome, Challenge, ChallengeStatus, Difficulty, Language } from "@/types";
import { listFriends, type MemberSummary } from "./friends";

export const CHALLENGE_MESSAGE_MAX = 280;
export const CHALLENGE_LIST_LIMIT = 50;
const SOLVED_OUTCOMES: AttemptOutcome[] = ["solved_clean", "solved_hints"];

export type ChallengeProblem = { id: string; slug: string; title: string; difficulty: Difficulty };

export type ChallengeListItem = {
  id: string;
  status: ChallengeStatus;
  /** null = either language. */
  language: Language | null;
  message: string | null;
  createdAt: Date;
  completedAt: Date | null;
  problem: ChallengeProblem;
  from: MemberSummary;
  to: MemberSummary;
  /** The other participant as seen by the viewer. */
  other: MemberSummary;
  /** "incoming" when the viewer is the recipient, "sent" when the viewer is the challenger. */
  direction: "incoming" | "sent";
};

export type ChallengeAttemptSummary = {
  attemptId: string;
  outcome: AttemptOutcome;
  durationSeconds: number;
  language: Language;
};

export type CompletedChallengeItem = ChallengeListItem & {
  /** The recipient's completing attempt (null only if it was deleted). */
  recipientAttempt: ChallengeAttemptSummary | null;
  /** The challenger's best attempt on the problem (solved first, then fastest; in the challenge language if set). */
  challengerAttempt: ChallengeAttemptSummary | null;
};

export type ChallengeLists = {
  /** Pending + accepted challenges sent to the viewer, newest first. */
  incoming: ChallengeListItem[];
  /** Challenges the viewer sent (any status), newest first. */
  sent: ChallengeListItem[];
  /** Completed challenges to or from the viewer, most recently completed first. */
  completed: CompletedChallengeItem[];
};

export type CreateChallengeInput = {
  toUserId: string;
  problemId: string;
  language: Language | null;
  message?: string | null;
};

const problemColumns = {
  id: problems.id,
  slug: problems.slug,
  title: problems.title,
  difficulty: problems.difficulty,
};

function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}

function normalizeMessage(message: string | null | undefined): string | null {
  const trimmed = message?.trim() ?? "";
  if (trimmed.length > CHALLENGE_MESSAGE_MAX) {
    throw new Error(`Message must be at most ${CHALLENGE_MESSAGE_MAX} characters`);
  }
  return trimmed || null;
}

export async function getChallengeProblem(problemId: string): Promise<ChallengeProblem | null> {
  const [row] = await db.select(problemColumns).from(problems).where(eq(problems.id, problemId)).limit(1);
  return row ?? null;
}

export type ChallengeBannerData = {
  id: string;
  status: ChallengeStatus;
  language: Language | null;
  message: string | null;
  from: { username: string; displayName: string };
};

/**
 * The challenge behind a problem page's `?challenge=<id>`, only if it is addressed to `viewerId`
 * and is for `problemId`; otherwise null (unknown ids and other people's challenges show nothing).
 */
export async function getChallengeBanner(
  viewerId: string,
  challengeId: string,
  problemId: string,
): Promise<ChallengeBannerData | null> {
  if (!/^[0-9a-f-]{36}$/i.test(challengeId)) return null;
  const [row] = await db
    .select({
      id: challenges.id,
      status: challenges.status,
      language: challenges.language,
      message: challenges.message,
      username: profiles.username,
      displayName: profiles.displayName,
    })
    .from(challenges)
    .innerJoin(profiles, eq(profiles.userId, challenges.fromUserId))
    .where(and(eq(challenges.id, challengeId), eq(challenges.toUserId, viewerId), eq(challenges.problemId, problemId)))
    .limit(1);
  if (!row) return null;
  const { username, displayName, ...rest } = row;
  return { ...rest, from: { username, displayName } };
}

/**
 * Challenges `toUserId` (an accepted friend) to solve `problemId`. If an open (pending/accepted)
 * challenge from the same user to the same friend for that problem exists, it's returned instead
 * (`created: false`) and nothing is posted.
 */
export async function createChallengeFor(
  userId: string,
  input: CreateChallengeInput,
): Promise<{ challenge: Challenge; created: boolean }> {
  const { toUserId, problemId, language } = input;
  if (toUserId === userId) throw new Error("You can't challenge yourself");
  const message = normalizeMessage(input.message);
  if (!(await areFriends(userId, toUserId))) throw new Error("You can only challenge friends");
  const problem = await getChallengeProblem(problemId);
  if (!problem) throw new Error("Problem not found");

  const [existing] = await db
    .select()
    .from(challenges)
    .where(
      and(
        eq(challenges.fromUserId, userId),
        eq(challenges.toUserId, toUserId),
        eq(challenges.problemId, problemId),
        inArray(challenges.status, ["pending", "accepted"]),
      ),
    )
    .orderBy(desc(challenges.createdAt))
    .limit(1);
  if (existing) return { challenge: existing, created: false };

  const [challenge] = await db
    .insert(challenges)
    .values({ fromUserId: userId, toUserId, problemId, language, message, status: "pending" })
    .returning();
  await recordActivity(userId, "challenge_sent", {
    challengeId: challenge.id,
    toUserId,
    problemId,
    slug: problem.slug,
    title: problem.title,
    language,
  });
  return { challenge, created: true };
}

/** Accepts or declines a pending challenge addressed to `userId`. */
export async function respondToChallengeFor(userId: string, challengeId: string, accept: boolean): Promise<Challenge> {
  const [row] = await db
    .update(challenges)
    .set(accept ? { status: "accepted", acceptedAt: new Date() } : { status: "declined" })
    .where(and(eq(challenges.id, challengeId), eq(challenges.toUserId, userId), eq(challenges.status, "pending")))
    .returning();
  if (!row) throw new Error("Challenge not found");
  return row;
}

type CompletingAttempt = {
  id: string;
  userId: string;
  language: Language;
  outcome: AttemptOutcome;
};

/** Posts `challenge_completed` (by the recipient) for each newly completed challenge. */
async function announceCompleted(
  rows: Pick<Challenge, "id" | "fromUserId" | "problemId">[],
  attempt: CompletingAttempt,
  problem: { slug: string; title: string },
) {
  for (const row of rows) {
    await recordActivity(attempt.userId, "challenge_completed", {
      challengeId: row.id,
      fromUserId: row.fromUserId,
      problemId: row.problemId,
      slug: problem.slug,
      title: problem.title,
      language: attempt.language,
      outcome: attempt.outcome,
      attemptId: attempt.id,
    });
  }
}

/**
 * Completes every accepted challenge that `attemptId` satisfies and posts `challenge_completed`
 * for each. Call right after inserting an attempt. Idempotent and race-safe (conditional update);
 * two queries when nothing matches. Returns the ids of the challenges completed by this call.
 */
export async function completeChallengesForAttempt(attemptId: string): Promise<string[]> {
  const [attempt] = await db
    .select({
      id: attempts.id,
      userId: attempts.userId,
      problemId: attempts.problemId,
      language: attempts.language,
      outcome: attempts.outcome,
      startedAt: attempts.startedAt,
      slug: problems.slug,
      title: problems.title,
    })
    .from(attempts)
    .innerJoin(problems, eq(problems.id, attempts.problemId))
    .where(eq(attempts.id, attemptId))
    .limit(1);
  if (!attempt || !SOLVED_OUTCOMES.includes(attempt.outcome)) return [];

  const completed = await db
    .update(challenges)
    .set({ status: "completed", completedAt: new Date(), completedAttemptId: attempt.id })
    .where(
      and(
        eq(challenges.status, "accepted"),
        eq(challenges.toUserId, attempt.userId),
        eq(challenges.problemId, attempt.problemId),
        or(isNull(challenges.language), eq(challenges.language, attempt.language)),
        // Only attempts started after accepting count. Compare in SQL: JS Dates drop the
        // microseconds Postgres keeps.
        lte(challenges.acceptedAt, sql`(select ${attempts.startedAt} from ${attempts} where ${attempts.id} = ${attempt.id})`),
      ),
    )
    .returning({ id: challenges.id, fromUserId: challenges.fromUserId, problemId: challenges.problemId });

  await announceCompleted(completed, attempt, attempt);
  return completed.map((c) => c.id);
}

const fromProfile = alias(profiles, "challenge_from");
const toProfile = alias(profiles, "challenge_to");

function selectChallenges() {
  return db
    .select({
      id: challenges.id,
      fromUserId: challenges.fromUserId,
      toUserId: challenges.toUserId,
      status: challenges.status,
      language: challenges.language,
      message: challenges.message,
      createdAt: challenges.createdAt,
      completedAt: challenges.completedAt,
      completedAttemptId: challenges.completedAttemptId,
      problem: problemColumns,
      from: {
        userId: fromProfile.userId,
        username: fromProfile.username,
        displayName: fromProfile.displayName,
        avatarUrl: fromProfile.avatarUrl,
      },
      to: {
        userId: toProfile.userId,
        username: toProfile.username,
        displayName: toProfile.displayName,
        avatarUrl: toProfile.avatarUrl,
      },
    })
    .from(challenges)
    .innerJoin(problems, eq(problems.id, challenges.problemId))
    .innerJoin(fromProfile, eq(fromProfile.userId, challenges.fromUserId))
    .innerJoin(toProfile, eq(toProfile.userId, challenges.toUserId));
}

type ChallengeRow = Awaited<ReturnType<ReturnType<typeof selectChallenges>["execute"]>>[number];

function toItem(viewerId: string, row: ChallengeRow): ChallengeListItem {
  const incoming = row.toUserId === viewerId;
  return {
    id: row.id,
    status: row.status,
    language: row.language,
    message: row.message,
    createdAt: row.createdAt,
    completedAt: row.completedAt,
    problem: row.problem,
    from: row.from,
    to: row.to,
    other: incoming ? row.from : row.to,
    direction: incoming ? "incoming" : "sent",
  };
}

/** Orders attempts best-first: solved before unsolved, then fastest, then earliest. */
function compareAttempts(
  a: { outcome: AttemptOutcome; durationSeconds: number; startedAt: Date },
  b: { outcome: AttemptOutcome; durationSeconds: number; startedAt: Date },
) {
  const solved = (o: AttemptOutcome) => (SOLVED_OUTCOMES.includes(o) ? 0 : 1);
  return (
    solved(a.outcome) - solved(b.outcome) ||
    a.durationSeconds - b.durationSeconds ||
    a.startedAt.getTime() - b.startedAt.getTime()
  );
}

/** Incoming, sent and completed challenges for `userId` (each capped at `limit`). */
export async function listChallengesFor(userId: string, limit = CHALLENGE_LIST_LIMIT): Promise<ChallengeLists> {
  const cap = Math.max(1, Math.min(limit, 200));
  const [incomingRows, sentRows, completedRows] = await Promise.all([
    selectChallenges()
      .where(and(eq(challenges.toUserId, userId), inArray(challenges.status, ["pending", "accepted"])))
      .orderBy(desc(challenges.createdAt))
      .limit(cap),
    selectChallenges().where(eq(challenges.fromUserId, userId)).orderBy(desc(challenges.createdAt)).limit(cap),
    selectChallenges()
      .where(
        and(
          eq(challenges.status, "completed"),
          or(eq(challenges.toUserId, userId), eq(challenges.fromUserId, userId)),
        ),
      )
      .orderBy(desc(sql`coalesce(${challenges.completedAt}, ${challenges.createdAt})`))
      .limit(cap),
  ]);

  // Comparison data in two batched queries.
  const completingIds = completedRows.map((r) => r.completedAttemptId).filter((id): id is string => !!id);
  const challengerIds = [...new Set(completedRows.map((r) => r.fromUserId))];
  const problemIds = [...new Set(completedRows.map((r) => r.problem.id))];
  const attemptColumns = {
    id: attempts.id,
    userId: attempts.userId,
    problemId: attempts.problemId,
    language: attempts.language,
    outcome: attempts.outcome,
    durationSeconds: attempts.durationSeconds,
    startedAt: attempts.startedAt,
  };
  const [completingAttempts, challengerAttempts] = completedRows.length
    ? await Promise.all([
        completingIds.length
          ? db.select(attemptColumns).from(attempts).where(inArray(attempts.id, completingIds))
          : Promise.resolve([]),
        db
          .select(attemptColumns)
          .from(attempts)
          .where(and(inArray(attempts.userId, challengerIds), inArray(attempts.problemId, problemIds))),
      ])
    : [[], []];

  const summary = (a: (typeof challengerAttempts)[number]): ChallengeAttemptSummary => ({
    attemptId: a.id,
    outcome: a.outcome,
    durationSeconds: a.durationSeconds,
    language: a.language,
  });
  const completingById = new Map(completingAttempts.map((a) => [a.id, a]));
  const sortedChallengerAttempts = [...challengerAttempts].sort(compareAttempts);

  const completed: CompletedChallengeItem[] = completedRows.map((row) => {
    const recipient = row.completedAttemptId ? completingById.get(row.completedAttemptId) : undefined;
    const best = sortedChallengerAttempts.find(
      (a) =>
        a.userId === row.fromUserId &&
        a.problemId === row.problem.id &&
        (row.language === null || a.language === row.language),
    );
    return {
      ...toItem(userId, row),
      recipientAttempt: recipient ? summary(recipient) : null,
      challengerAttempt: best ? summary(best) : null,
    };
  });

  return {
    incoming: incomingRows.map((r) => toItem(userId, r)),
    sent: sentRows.map((r) => toItem(userId, r)),
    completed,
  };
}

/** Friends the user can challenge (accepted friends, sorted by name). */
export async function getChallengeTargets(userId: string): Promise<MemberSummary[]> {
  return listFriends(userId);
}

/** Problems whose title or slug contains `query` (case-insensitive). Empty query → []. */
export async function searchProblemsForChallenge(query: string, limit = 20): Promise<ChallengeProblem[]> {
  const q = query.trim();
  if (!q) return [];
  const pattern = `%${escapeLike(q)}%`;
  return db
    .select(problemColumns)
    .from(problems)
    .where(or(ilike(problems.title, pattern), ilike(problems.slug, pattern)))
    .orderBy(asc(problems.title))
    .limit(Math.max(1, Math.min(limit, 50)));
}
