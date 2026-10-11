"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { LANGUAGE_IDS, type Language } from "@/lib/language";
import { MAX_DRILL_SECONDS, saveDrill, type SaveDrillResult } from "./service";

const submitDrillSchema = z.object({
  patternId: z.uuid(),
  language: z.enum(LANGUAGE_IDS as [Language, ...Language[]]),
  code: z.string().max(20_000),
  rating: z.enum(["perfect", "minor_slip", "forgot"]),
  durationSeconds: z.number().int().min(0).max(MAX_DRILL_SECONDS * 10),
  timeZone: z.string().max(64).optional(),
});

/**
 * Saves a finished drill (template_drills + FSRS review + feed events) for the signed-in user.
 * Study time is logged separately by the client via startStudySession/endStudySession("drill").
 */
export async function submitDrillAction(raw: unknown): Promise<SaveDrillResult> {
  const user = await getCurrentUser();
  const input = submitDrillSchema.parse(raw);
  const result = await saveDrill(user.id, input);
  revalidatePath("/patterns");
  revalidatePath(`/patterns/${result.slug}`);
  return result;
}
