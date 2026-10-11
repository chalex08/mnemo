"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { LANGUAGE_IDS, type Language } from "@/lib/language";
import { ensureReviewItem, getReviewItem } from "@/lib/srs";
import { masteryLevel, type MasteryLevel } from "./mastery";

const addToReviewSchema = z.object({
  patternId: z.uuid(),
  language: z.enum(LANGUAGE_IDS as [Language, ...Language[]]),
});

/** Adds the pattern's template (in one language) to the user's review queue. Idempotent. */
export async function addTemplateToReviewAction(
  raw: unknown,
): Promise<{ alreadyQueued: boolean; mastery: MasteryLevel }> {
  const user = await getCurrentUser();
  const { patternId, language } = addToReviewSchema.parse(raw);
  const existing = await getReviewItem(user.id, "template", patternId, language);
  const item = existing ?? (await ensureReviewItem(user.id, "template", patternId, language));
  if (!existing) revalidatePath("/patterns", "layout");
  return { alreadyQueued: !!existing, mastery: masteryLevel(item) };
}
