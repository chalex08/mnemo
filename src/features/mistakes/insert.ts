/**
 * Server-side mistake insertion shared by the /mistakes page and the problem attempt flow.
 * Callers must pass the authenticated user's id (never a client-supplied one).
 */
import "server-only";
import { z } from "zod";
import { db } from "@/db";
import { mistakes } from "@/db/schema";
import { LANGUAGE_IDS, type Language } from "@/lib/language";
import { MISTAKE_CATEGORIES } from "./categories";

export const mistakeInputSchema = z.object({
  category: z.enum(MISTAKE_CATEGORIES),
  note: z.string().trim().max(2000).default(""),
  patternId: z.uuid().nullable().optional(),
  language: z.enum(LANGUAGE_IDS as [Language, ...Language[]]).nullable().optional(),
});

export type MistakeInput = z.input<typeof mistakeInputSchema>;

/**
 * Inserts a mistake for `userId`. When `attemptId` is given the mistake inherits the
 * attempt's language (passed by the caller as `attemptLanguage`), overriding `input.language`.
 */
export async function insertMistakeFor(
  userId: string,
  raw: MistakeInput,
  attempt?: { attemptId: string; attemptLanguage: Language },
) {
  const data = mistakeInputSchema.parse(raw);
  const [row] = await db
    .insert(mistakes)
    .values({
      userId,
      category: data.category,
      note: data.note,
      patternId: data.patternId ?? null,
      language: attempt ? attempt.attemptLanguage : (data.language ?? null),
      attemptId: attempt?.attemptId ?? null,
    })
    .returning({ id: mistakes.id });
  return row;
}
