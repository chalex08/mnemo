/**
 * Data for /u/[username]. Server-only.
 * The header is visible to every member; everything else requires canViewUserData.
 */
import "server-only";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { attempts, problems, profiles, userSettings } from "@/db/schema";
import { canViewUserData } from "@/lib/social";
import type { Language } from "@/lib/language";
import type { AttemptOutcome, Difficulty } from "@/types";
import { limitDb } from "../db-limit";

export type ProfileHeader = {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  bio: string | null;
  createdAt: Date;
};

/** Onboarded member by username (case-insensitive), or null. */
export async function getProfileByUsername(username: string): Promise<ProfileHeader | null> {
  const [row] = await db
    .select({
      userId: profiles.userId,
      username: profiles.username,
      displayName: profiles.displayName,
      avatarUrl: profiles.avatarUrl,
      bio: profiles.bio,
      createdAt: profiles.createdAt,
    })
    .from(profiles)
    .where(and(sql`lower(${profiles.username}) = lower(${username})`, eq(profiles.onboarded, true)))
    .limit(1);
  return row ?? null;
}

/** Whether `ownerId` shares solution code with friends (defaults to true if settings were never created). */
export async function sharesSolutions(ownerId: string): Promise<boolean> {
  const [row] = await limitDb(() =>
    db
      .select({ share: userSettings.shareSolutionsWithFriends })
      .from(userSettings)
      .where(eq(userSettings.userId, ownerId))
      .limit(1),
  );
  return row?.share ?? true;
}

export type SolvedProblem = {
  problemId: string;
  slug: string;
  title: string;
  difficulty: Difficulty;
  language: Language;
  /** Best outcome: solved_clean beats solved_hints. */
  bestOutcome: Extract<AttemptOutcome, "solved_clean" | "solved_hints">;
  fastestSeconds: number;
  lastSolvedAt: Date;
};

const OUTCOME_RANK = sql`case ${attempts.outcome} when 'solved_clean' then 0 else 1 end`;

/**
 * Problems `ownerId` has solved, one row per problem × language, most recent first.
 * Caller must have checked canViewUserData.
 */
export async function getSolvedProblems(ownerId: string, limit = 100): Promise<SolvedProblem[]> {
  const rows = await limitDb(() =>
    db
      .select({
        problemId: attempts.problemId,
        slug: problems.slug,
        title: problems.title,
        difficulty: problems.difficulty,
        language: attempts.language,
        bestRank: sql<number>`min(${OUTCOME_RANK})::int`,
        fastestSeconds: sql<number>`min(${attempts.durationSeconds})::int`,
        lastSolvedAt: sql<Date>`max(${attempts.startedAt})`.mapWith((v: string | Date) => new Date(v)),
      })
      .from(attempts)
      .innerJoin(problems, eq(problems.id, attempts.problemId))
      .where(and(eq(attempts.userId, ownerId), inArray(attempts.outcome, ["solved_clean", "solved_hints"])))
      .groupBy(attempts.problemId, problems.slug, problems.title, problems.difficulty, attempts.language)
      .orderBy(desc(sql`max(${attempts.startedAt})`))
      .limit(Math.max(1, Math.min(limit, 500))),
  );
  return rows.map(({ bestRank, ...r }) => ({ ...r, bestOutcome: bestRank === 0 ? "solved_clean" : "solved_hints" }));
}

export type SharedSolution = {
  code: string;
  language: Language;
  outcome: AttemptOutcome;
  durationSeconds: number;
  startedAt: Date;
};

/**
 * The owner's most recent solved attempt code for a problem in a language — only when the viewer may see the
 * owner's data and the owner shares solutions (or it's the viewer's own). Null otherwise.
 */
export async function getSharedSolution(
  viewerId: string,
  ownerId: string,
  problemId: string,
  language: Language,
): Promise<SharedSolution | null> {
  if (!(await canViewUserData(viewerId, ownerId))) return null;
  if (viewerId !== ownerId && !(await sharesSolutions(ownerId))) return null;
  const [row] = await db
    .select({
      code: attempts.code,
      language: attempts.language,
      outcome: attempts.outcome,
      durationSeconds: attempts.durationSeconds,
      startedAt: attempts.startedAt,
    })
    .from(attempts)
    .where(
      and(
        eq(attempts.userId, ownerId),
        eq(attempts.problemId, problemId),
        eq(attempts.language, language),
        inArray(attempts.outcome, ["solved_clean", "solved_hints"]),
      ),
    )
    .orderBy(desc(attempts.startedAt))
    .limit(1);
  return row ?? null;
}
