"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { profiles } from "@/db/schema";
import { getCurrentUser, getSessionUser } from "@/lib/auth";
import { isUniqueViolation } from "@/lib/auth/db-errors";
import { avatarFromSession, isUsernameTaken } from "@/lib/auth/membership";
import {
  preferencesSchema,
  profileSettingsSchema,
  toFieldErrors,
  type FieldErrors,
} from "@/lib/auth/validation";
import { updateUserSettings } from "@/lib/settings";

export type SettingsFormState = { ok?: boolean; savedAt?: number; errors?: FieldErrors };

/** Saves display name, username, bio and avatar override. */
export async function updateProfileAction(
  _prev: SettingsFormState,
  formData: FormData,
): Promise<SettingsFormState> {
  const user = await getCurrentUser();
  const parsed = profileSettingsSchema.safeParse({
    username: String(formData.get("username") ?? ""),
    displayName: String(formData.get("displayName") ?? ""),
    bio: String(formData.get("bio") ?? ""),
    avatarUrl: String(formData.get("avatarUrl") ?? ""),
  });
  if (!parsed.success) return { ok: false, errors: toFieldErrors(parsed.error) };
  const input = parsed.data;

  if (input.username !== user.profile.username && (await isUsernameTaken(input.username, user.id))) {
    return { ok: false, errors: { username: "That username is taken." } };
  }

  // Blank avatar URL = back to the provider (GitHub) avatar, or initials.
  let avatarUrl = input.avatarUrl;
  if (avatarUrl === null) {
    const sessionUser = await getSessionUser();
    avatarUrl = sessionUser ? avatarFromSession(sessionUser) : null;
  }

  try {
    await db
      .update(profiles)
      .set({ username: input.username, displayName: input.displayName, bio: input.bio, avatarUrl })
      .where(eq(profiles.userId, user.id));
  } catch (err) {
    if (isUniqueViolation(err)) return { ok: false, errors: { username: "That username was just taken." } };
    throw err;
  }

  revalidatePath("/", "layout");
  return { ok: true, savedAt: Date.now() };
}

/** Saves study preferences (language change is reflected by the global toggle). */
export async function updatePreferencesAction(
  _prev: SettingsFormState,
  formData: FormData,
): Promise<SettingsFormState> {
  const user = await getCurrentUser();
  const parsed = preferencesSchema.safeParse({
    preferredLanguage: formData.get("preferredLanguage"),
    weeklyHoursTarget: formData.get("weeklyHoursTarget"),
    newFlashcardsPerDay: formData.get("newFlashcardsPerDay"),
    problemTimerMinutes: formData.get("problemTimerMinutes"),
    shareSolutionsWithFriends: formData.get("shareSolutionsWithFriends") === "on",
  });
  if (!parsed.success) return { ok: false, errors: toFieldErrors(parsed.error) };

  await updateUserSettings(user.id, parsed.data);
  revalidatePath("/", "layout");
  return { ok: true, savedAt: Date.now() };
}
