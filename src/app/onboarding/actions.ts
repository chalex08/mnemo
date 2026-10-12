"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { profiles } from "@/db/schema";
import { autoFriendInviter } from "@/features/social/friends";
import { recordActivity } from "@/lib/activity";
import { isUniqueViolation } from "@/lib/auth/db-errors";
import { isUsernameTaken } from "@/lib/auth/membership";
import { getAuthState } from "@/lib/auth/state";
import { onboardingSchema, toFieldErrors, type FieldErrors } from "@/lib/auth/validation";
import { updateUserSettings } from "@/lib/settings";

export type OnboardingState = { errors?: FieldErrors; message?: string };

/** Completes onboarding: saves profile + language, records "joined", befriends the inviter, → /today. */
export async function completeOnboardingAction(
  _prev: OnboardingState,
  formData: FormData,
): Promise<OnboardingState> {
  // The user isn't onboarded yet, so getCurrentUser() would bounce them here.
  const { sessionUser, profile } = await getAuthState();
  if (!sessionUser) redirect("/login");
  if (!profile) redirect("/invite-only");
  if (profile.onboarded) redirect("/today");

  const parsed = onboardingSchema.safeParse({
    username: String(formData.get("username") ?? ""),
    displayName: String(formData.get("displayName") ?? ""),
    bio: String(formData.get("bio") ?? ""),
    preferredLanguage: formData.get("preferredLanguage"),
  });
  if (!parsed.success) return { errors: toFieldErrors(parsed.error) };
  const input = parsed.data;

  if (await isUsernameTaken(input.username, profile.userId)) {
    return { errors: { username: "That username is taken." } };
  }

  try {
    await db
      .update(profiles)
      .set({
        username: input.username,
        displayName: input.displayName,
        bio: input.bio,
        onboarded: true,
        lastActiveAt: new Date(),
      })
      .where(eq(profiles.userId, profile.userId));
  } catch (err) {
    if (isUniqueViolation(err)) return { errors: { username: "That username was just taken." } };
    throw err;
  }

  await updateUserSettings(profile.userId, { preferredLanguage: input.preferredLanguage });
  await recordActivity(profile.userId, "joined", { invitedBy: profile.invitedBy });
  // New members start out as friends with whoever invited them (idempotent; no-op without an inviter).
  await autoFriendInviter(profile.userId);

  revalidatePath("/", "layout");
  redirect("/today");
}
