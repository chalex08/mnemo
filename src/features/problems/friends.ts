/**
 * Friends' solutions for a problem. Server-only.
 *
 * Friend data is only revealed once the viewer has attempted the problem themselves
 * (any language, any outcome), so nobody can peek before trying.
 */
import "server-only";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { attempts, profiles, userSettings } from "@/db/schema";
import type { Language } from "@/lib/language";
import { canViewUserData, getFriendIds } from "@/lib/social";
import type { AttemptOutcome } from "@/types";

export type FriendSolution = {
  attemptId: string;
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  language: Language;
  outcome: AttemptOutcome;
  durationSeconds: number;
  keyInsight: string | null;
  startedAt: Date;
};

const SOLVED: AttemptOutcome[] = ["solved_clean", "solved_hints"];

/** `coalesce(share_solutions_with_friends, true)` — a missing settings row means the default (share). */
const sharesSolutions = sql<boolean>`coalesce(${userSettings.shareSolutionsWithFriends}, true)`;

/** True if `userId` has any attempt (mock or not) on `problemId`. */
export async function hasAttemptedProblem(userId: string, problemId: string): Promise<boolean> {
  const rows = await db
    .select({ id: attempts.id })
    .from(attempts)
    .where(and(eq(attempts.userId, userId), eq(attempts.problemId, problemId)))
    .limit(1);
  return rows.length > 0;
}

/**
 * Latest solved (clean/hints, non-mock) attempt per accepted friend per language, newest first,
 * for friends who share solutions. Returns [] until the viewer has attempted the problem. No code.
 */
export async function getFriendSolutions(viewerId: string, problemId: string): Promise<FriendSolution[]> {
  if (!(await hasAttemptedProblem(viewerId, problemId))) return [];
  const friendIds = await getFriendIds(viewerId);
  if (friendIds.length === 0) return [];

  const rows = await db
    .selectDistinctOn([attempts.userId, attempts.language], {
      attemptId: attempts.id,
      userId: attempts.userId,
      username: profiles.username,
      displayName: profiles.displayName,
      avatarUrl: profiles.avatarUrl,
      language: attempts.language,
      outcome: attempts.outcome,
      durationSeconds: attempts.durationSeconds,
      keyInsight: attempts.keyInsight,
      startedAt: attempts.startedAt,
    })
    .from(attempts)
    .innerJoin(profiles, eq(profiles.userId, attempts.userId))
    .leftJoin(userSettings, eq(userSettings.userId, attempts.userId))
    .where(
      and(
        eq(attempts.problemId, problemId),
        inArray(attempts.userId, friendIds),
        inArray(attempts.outcome, SOLVED),
        eq(attempts.isMock, false),
        sharesSolutions,
      ),
    )
    .orderBy(attempts.userId, attempts.language, desc(attempts.startedAt));

  return rows.sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime());
}

/**
 * Code of another member's solved attempt, if `viewerId` may see it: the viewer has attempted the
 * same problem, can view the owner's data (self or accepted friend), the owner shares solutions,
 * and the attempt is a non-mock solve. Returns null otherwise.
 */
export async function getFriendSolutionCode(
  viewerId: string,
  attemptId: string,
): Promise<{ attemptId: string; language: Language; code: string } | null> {
  const [row] = await db
    .select({
      id: attempts.id,
      userId: attempts.userId,
      problemId: attempts.problemId,
      language: attempts.language,
      outcome: attempts.outcome,
      isMock: attempts.isMock,
      code: attempts.code,
      shares: sharesSolutions,
    })
    .from(attempts)
    .leftJoin(userSettings, eq(userSettings.userId, attempts.userId))
    .where(eq(attempts.id, attemptId))
    .limit(1);
  if (!row) return null;
  if (row.isMock || !SOLVED.includes(row.outcome)) return null;
  if (row.userId !== viewerId && !row.shares) return null;
  if (!(await hasAttemptedProblem(viewerId, row.problemId))) return null;
  if (!(await canViewUserData(viewerId, row.userId))) return null;
  return { attemptId: row.id, language: row.language, code: row.code };
}
