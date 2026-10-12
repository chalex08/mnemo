"use server";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { patterns } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { LANGUAGE_IDS } from "@/lib/language";
import { ensureReviewItem, getReviewItem } from "@/lib/srs";
import { masteryLevel, type MasteryLevel } from "./mastery";
import { deleteCustomTemplate, saveCustomTemplate } from "./user-templates";
import { USER_TEMPLATE_MAX } from "./user-templates-core";

const addToReviewSchema = z.object({
  patternId: z.uuid(),
  language: z.enum(LANGUAGE_IDS),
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

const customTemplateKey = {
  patternId: z.uuid(),
  language: z.enum(LANGUAGE_IDS),
};

const saveCustomTemplateSchema = z.object({
  ...customTemplateKey,
  code: z
    .string()
    .max(USER_TEMPLATE_MAX, `Keep it under ${USER_TEMPLATE_MAX.toLocaleString("en")} characters`)
    .refine((c) => c.trim().length > 0, "Your template can't be empty"),
});

export type CustomTemplateResult = { ok: true } | { ok: false; error: string };

/** Saves the signed-in user's own template for a pattern in one language (replaces any previous one). */
export async function saveCustomTemplateAction(raw: unknown): Promise<CustomTemplateResult> {
  const user = await getCurrentUser();
  const parsed = saveCustomTemplateSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid template" };
  const { patternId, language, code } = parsed.data;
  const [pattern] = await db.select({ slug: patterns.slug }).from(patterns).where(eq(patterns.id, patternId)).limit(1);
  if (!pattern) return { ok: false, error: "That pattern wasn't found." };
  await saveCustomTemplate(user.id, { patternId, language, code });
  revalidatePath(`/patterns/${pattern.slug}`);
  revalidatePath("/drills");
  return { ok: true };
}

/** Deletes the signed-in user's own template, so the reference template applies again. */
export async function resetCustomTemplateAction(raw: unknown): Promise<CustomTemplateResult> {
  const user = await getCurrentUser();
  const { patternId, language } = z.object(customTemplateKey).parse(raw);
  await deleteCustomTemplate(user.id, patternId, language);
  const [pattern] = await db.select({ slug: patterns.slug }).from(patterns).where(eq(patterns.id, patternId)).limit(1);
  if (pattern) revalidatePath(`/patterns/${pattern.slug}`);
  revalidatePath("/drills");
  return { ok: true };
}
