"use server";
/**
 * Mistake server actions. Each one authenticates itself and only touches the caller's rows.
 */
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { attempts, mistakes } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import type { Language } from "@/lib/language";
import { insertMistakeFor, mistakeInputSchema } from "./insert";

export type MistakeActionResult = { ok: true; id: string } | { ok: false; error: string };

const logInputSchema = mistakeInputSchema.extend({
  /** Optional: link the mistake to one of the caller's attempts (its language wins). */
  attemptId: z.uuid().nullable().optional(),
});

/** Logs a mistake for the signed-in user. Accepts a plain object (see `mistakeInputSchema`) plus optional `attemptId`. */
export async function logMistakeAction(raw: unknown): Promise<MistakeActionResult> {
  const user = await getCurrentUser();
  const parsed = logInputSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Please check the form — some fields are invalid." };
  const { attemptId, ...input } = parsed.data;

  let attempt: { attemptId: string; attemptLanguage: Language } | undefined;
  if (attemptId) {
    const [row] = await db
      .select({ id: attempts.id, language: attempts.language })
      .from(attempts)
      .where(and(eq(attempts.id, attemptId), eq(attempts.userId, user.id)))
      .limit(1);
    if (!row) return { ok: false, error: "That attempt wasn't found." };
    attempt = { attemptId: row.id, attemptLanguage: row.language };
  }

  try {
    const row = await insertMistakeFor(user.id, input, attempt);
    revalidatePath("/mistakes");
    return { ok: true, id: row.id };
  } catch {
    // Most likely an unknown pattern id (FK violation).
    return { ok: false, error: "Couldn't save the mistake. Try again." };
  }
}

/** Deletes one of the signed-in user's mistakes. Other users' mistakes are reported as not found. */
export async function deleteMistakeAction(id: unknown): Promise<MistakeActionResult> {
  const user = await getCurrentUser();
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return { ok: false, error: "Mistake not found." };

  const deleted = await db
    .delete(mistakes)
    .where(and(eq(mistakes.id, parsed.data), eq(mistakes.userId, user.id)))
    .returning({ id: mistakes.id });
  if (deleted.length === 0) return { ok: false, error: "Mistake not found." };

  revalidatePath("/mistakes");
  return { ok: true, id: deleted[0].id };
}
