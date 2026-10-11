"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isUsernameTaken } from "./membership";
import { safeNextPath } from "./redirect";
import { getSiteUrl } from "./site-url";
import { getAuthState } from "./state";
import { validateUsername } from "./validation";

function callbackUrl(siteUrl: string, next: FormDataEntryValue | null | undefined): string {
  const url = new URL("/auth/callback", siteUrl);
  const safe = typeof next === "string" ? safeNextPath(next, "") : "";
  if (safe) url.searchParams.set("next", safe);
  return url.toString();
}

/** Signs out the current user and redirects to /login. */
export async function signOutAction(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

/**
 * Starts GitHub OAuth (PKCE) and redirects to GitHub. Use as a form action;
 * an optional `next` field is carried through /auth/callback.
 */
export async function signInWithGitHubAction(formData?: FormData): Promise<void> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "github",
    options: { redirectTo: callbackUrl(await getSiteUrl(), formData?.get("next")) },
  });
  if (error || !data.url) redirect("/login?error=oauth_start_failed");
  redirect(data.url);
}

export type EmailSignInState =
  | { status: "idle" }
  | { status: "sent"; email: string }
  | { status: "error"; message: string };

const emailSchema = z.email("Enter a valid email address.").max(320);

/**
 * Sends a magic link (PKCE) to `formData.email`. The link must be opened in
 * the same browser. Returns a state for useActionState.
 */
export async function signInWithEmailAction(formData: FormData): Promise<EmailSignInState> {
  const parsed = emailSchema.safeParse(String(formData.get("email") ?? "").trim().toLowerCase());
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: parsed.data,
    options: {
      shouldCreateUser: true,
      emailRedirectTo: callbackUrl(await getSiteUrl(), formData.get("next")),
    },
  });
  if (error) {
    const rateLimited = error.status === 429 || /rate limit/i.test(error.message);
    return {
      status: "error",
      message: rateLimited
        ? "Too many emails sent recently. Wait a minute and try again."
        : "Couldn't send the sign-in email. Please try again.",
    };
  }
  return { status: "sent", email: parsed.data };
}

export type UsernameAvailability = { available: boolean; error?: string };

/**
 * Live username check for /onboarding and /settings. Requires a signed-in
 * user with a profile (onboarded or not); their own username counts as available.
 */
export async function checkUsernameAvailableAction(username: string): Promise<UsernameAvailability> {
  const { profile } = await getAuthState();
  if (!profile) return { available: false, error: "Sign in again to continue." };

  const check = validateUsername(String(username ?? ""));
  if (!check.ok) return { available: false, error: check.error };
  if (check.username === profile.username) return { available: true };
  if (await isUsernameTaken(check.username, profile.userId)) {
    return { available: false, error: "That username is taken." };
  }
  return { available: true };
}
