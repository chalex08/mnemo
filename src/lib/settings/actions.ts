"use server";
/**
 * Server actions for settings that client components call directly.
 * (The full settings form lives in src/app/(app)/settings and may define its own actions.)
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { LANGUAGE_IDS, type Language } from "@/lib/language";
import { updateUserSettings } from "./index";

const languageSchema = z.enum(LANGUAGE_IDS as [Language, ...Language[]]);

/** Persists the user's preferred code language (used by the global language toggle). */
export async function setPreferredLanguageAction(language: Language): Promise<void> {
  const parsed = languageSchema.parse(language);
  const user = await getCurrentUser();
  await updateUserSettings(user.id, { preferredLanguage: parsed });
  revalidatePath("/", "layout");
}
