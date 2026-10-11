import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getAuthState } from "@/lib/auth/state";
import { suggestUsername } from "@/lib/auth/validation";
import { getUserSettings } from "@/lib/settings";
import { OnboardingForm } from "./onboarding-form";

export const metadata: Metadata = { title: "Welcome" };

export default async function OnboardingPage() {
  const { sessionUser, profile } = await getAuthState();
  if (!sessionUser) redirect("/login?next=/onboarding");
  if (!profile) redirect("/invite-only");
  if (profile.onboarded) redirect("/today");

  const settings = await getUserSettings(profile.userId);
  const githubLogin = sessionUser.metadata.user_name ?? sessionUser.metadata.preferred_username;

  return (
    <OnboardingForm
      defaults={{
        username: suggestUsername(typeof githubLogin === "string" ? githubLogin : null),
        displayName: profile.displayName,
        bio: profile.bio ?? "",
        avatarUrl: profile.avatarUrl,
        preferredLanguage: settings.preferredLanguage,
      }}
    />
  );
}
