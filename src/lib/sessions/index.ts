"use server";
/**
 * Study-session tracking (time spent studying, for dashboards / weekly hours target).
 * Server actions: callable from client components (e.g. start on page mount, end on finish/unload).
 *
 * @example
 *   const { id } = await startStudySession("review");
 *   // ... later
 *   const session = await endStudySession(id); // session.minutes
 */
import { z } from "zod";
import { db } from "@/db";
import { studySessionKindEnum } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import type { StudySession, StudySessionKind } from "@/types";
import { endStudySessionFor, startStudySessionFor } from "./core";

const kindSchema = z.enum(studySessionKindEnum.enumValues);
const idSchema = z.uuid();

/** Starts a study session of `kind` for the current user. Also bumps profiles.last_active_at. */
export async function startStudySession(kind: StudySessionKind): Promise<{ id: string; startedAt: Date }> {
  const parsedKind = kindSchema.parse(kind);
  const user = await getCurrentUser();
  return startStudySessionFor(db, user.id, parsedKind);
}

/**
 * Ends the current user's session `id`, recording rounded minutes (capped at 4h).
 * Idempotent; throws if the session doesn't belong to the current user.
 */
export async function endStudySession(id: string): Promise<StudySession> {
  const parsedId = idSchema.parse(id);
  const user = await getCurrentUser();
  return endStudySessionFor(db, user.id, parsedId);
}
