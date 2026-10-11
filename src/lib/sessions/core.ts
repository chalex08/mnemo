/**
 * Study-session DB logic, parameterised by the database client so it can be used from
 * server actions (src/lib/sessions/index.ts), the demo seed (tsx, no "server-only") and tests.
 * Feature code should call the server actions in "@/lib/sessions" instead.
 */
import { and, eq } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type * as schema from "@/db/schema";
import { profiles, studySessions } from "@/db/schema";
import type { StudySession, StudySessionKind } from "@/types";

/** Any Drizzle Postgres client using the Mnemo schema (postgres-js in the app, PGlite in tests). */
export type DbClient = PgDatabase<PgQueryResultHKT, typeof schema>;

/** Sessions longer than this are assumed abandoned and capped when ended. */
export const MAX_SESSION_MINUTES = 240;

/** Whole minutes between two instants, rounded, clamped to [0, MAX_SESSION_MINUTES]. */
export function sessionMinutes(startedAt: Date, endedAt: Date): number {
  const minutes = Math.round((endedAt.getTime() - startedAt.getTime()) / 60_000);
  return Math.max(0, Math.min(minutes, MAX_SESSION_MINUTES));
}

/** Sets profiles.last_active_at = now for the user. */
export async function touchLastActive(db: DbClient, userId: string, now: Date = new Date()): Promise<void> {
  await db.update(profiles).set({ lastActiveAt: now }).where(eq(profiles.userId, userId));
}

/** Inserts an open study session for the user and bumps last_active_at. */
export async function startStudySessionFor(
  db: DbClient,
  userId: string,
  kind: StudySessionKind,
  now: Date = new Date(),
): Promise<{ id: string; startedAt: Date }> {
  const [row] = await db
    .insert(studySessions)
    .values({ userId, kind, startedAt: now })
    .returning({ id: studySessions.id, startedAt: studySessions.startedAt });
  await touchLastActive(db, userId, now);
  return row;
}

/**
 * Ends one of the user's sessions: sets ended_at and minutes (capped at MAX_SESSION_MINUTES;
 * a capped session's ended_at is started_at + the cap). Idempotent: an already-ended session
 * is returned unchanged. Throws "Study session not found" for unknown or other users' sessions.
 */
export async function endStudySessionFor(
  db: DbClient,
  userId: string,
  id: string,
  now: Date = new Date(),
): Promise<StudySession> {
  const [session] = await db
    .select()
    .from(studySessions)
    .where(and(eq(studySessions.id, id), eq(studySessions.userId, userId)))
    .limit(1);
  if (!session) throw new Error("Study session not found");
  if (session.endedAt) return session;

  const minutes = sessionMinutes(session.startedAt, now);
  const capped = now.getTime() - session.startedAt.getTime() > MAX_SESSION_MINUTES * 60_000;
  const endedAt = capped ? new Date(session.startedAt.getTime() + MAX_SESSION_MINUTES * 60_000) : now;
  const [updated] = await db
    .update(studySessions)
    .set({ endedAt, minutes })
    .where(and(eq(studySessions.id, id), eq(studySessions.userId, userId)))
    .returning();
  await touchLastActive(db, userId, now);
  return updated;
}
