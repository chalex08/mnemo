"use server";
/**
 * Flashcard server actions. Each one authenticates via getCurrentUser(), validates with zod and
 * scopes everything by the session user's id (never a client-supplied user id).
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { deleteReviewItem, recordReview } from "@/lib/srs";
import type { CardFields } from "@/lib/srs/core";
import {
  createOwnFlashcard,
  deleteOwnFlashcard,
  getVisibleFlashcard,
  UnknownPatternError,
  updateOwnFlashcard,
} from "./queries";
import { flashcardIdSchema, flashcardInputSchema, flashcardUpdateSchema, reviewInputSchema } from "./schemas";

export type ActionResult<T = undefined> =
  | ({ ok: true } & (T extends undefined ? object : { data: T }))
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    out[key] ??= issue.message;
  }
  return out;
}

function invalid(error: z.ZodError): { ok: false; error: string; fieldErrors: Record<string, string> } {
  return { ok: false, error: "Please fix the highlighted fields.", fieldErrors: fieldErrors(error) };
}

function revalidateFlashcards() {
  revalidatePath("/flashcards", "layout");
}

/** Creates a private custom card for the current user. */
export async function createFlashcardAction(raw: unknown): Promise<ActionResult<{ id: string }>> {
  const user = await getCurrentUser();
  const parsed = flashcardInputSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error);
  try {
    const { id } = await createOwnFlashcard(user.id, parsed.data);
    revalidateFlashcards();
    return { ok: true, data: { id } };
  } catch (e) {
    if (e instanceof UnknownPatternError) return { ok: false, error: "Unknown pattern", fieldErrors: { patternId: "Unknown pattern" } };
    throw e;
  }
}

/** Edits one of the current user's own cards. */
export async function updateFlashcardAction(raw: unknown): Promise<ActionResult> {
  const user = await getCurrentUser();
  const parsed = flashcardUpdateSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error);
  try {
    const updated = await updateOwnFlashcard(user.id, parsed.data);
    if (!updated) return { ok: false, error: "You can only edit your own cards." };
    revalidateFlashcards();
    return { ok: true };
  } catch (e) {
    if (e instanceof UnknownPatternError) return { ok: false, error: "Unknown pattern", fieldErrors: { patternId: "Unknown pattern" } };
    throw e;
  }
}

/** Deletes one of the current user's own cards. */
export async function deleteFlashcardAction(raw: unknown): Promise<ActionResult> {
  const user = await getCurrentUser();
  const parsed = flashcardIdSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error);
  const deleted = await deleteOwnFlashcard(user.id, parsed.data.id);
  if (!deleted) return { ok: false, error: "You can only delete your own cards." };
  // Drop its review item too, so no orphaned card lingers in review_items (CR-503).
  await deleteReviewItem(user.id, "flashcard", parsed.data.id);
  revalidateFlashcards();
  return { ok: true };
}

/** Records an FSRS rating for a visible card (language-neutral review item). */
export async function recordFlashcardReviewAction(raw: unknown): Promise<ActionResult<{ review: CardFields }>> {
  const user = await getCurrentUser();
  const parsed = reviewInputSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error);
  const { cardId, rating, durationMs } = parsed.data;
  const card = await getVisibleFlashcard(user.id, cardId);
  if (!card) return { ok: false, error: "Card not found." };
  const { item } = await recordReview(user.id, "flashcard", card.id, rating, durationMs);
  return {
    ok: true,
    data: {
      review: {
        due: item.due,
        stability: item.stability,
        difficulty: item.difficulty,
        elapsedDays: item.elapsedDays,
        scheduledDays: item.scheduledDays,
        learningSteps: item.learningSteps,
        reps: item.reps,
        lapses: item.lapses,
        state: item.state,
        lastReview: item.lastReview,
      },
    },
  };
}
