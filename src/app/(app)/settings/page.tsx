import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/page-header";
import { getCurrentUser, getSessionUser } from "@/lib/auth";
import { avatarFromSession } from "@/lib/auth/membership";
import { getUserSettings } from "@/lib/settings";
import { PreferencesForm, ProfileForm } from "./settings-forms";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const user = await getCurrentUser();
  const [settings, sessionUser] = await Promise.all([getUserSettings(user.id), getSessionUser()]);
  const providerAvatar = sessionUser ? avatarFromSession(sessionUser) : null;
  const { profile } = user;

  return (
    <div className="mx-auto w-full max-w-2xl">
      <PageHeader title="Settings" description="Your profile and study preferences." />
      <div className="space-y-6">
        <ProfileForm
          profile={{
            username: profile.username,
            displayName: profile.displayName,
            bio: profile.bio ?? "",
            avatarUrl: profile.avatarUrl,
            // Only show an override if it differs from the provider avatar.
            avatarOverride: profile.avatarUrl && profile.avatarUrl !== providerAvatar ? profile.avatarUrl : "",
          }}
        />
        <PreferencesForm
          settings={{
            preferredLanguage: settings.preferredLanguage,
            weeklyHoursTarget: settings.weeklyHoursTarget,
            newFlashcardsPerDay: settings.newFlashcardsPerDay,
            problemTimerMinutes: settings.problemTimerMinutes,
            shareSolutionsWithFriends: settings.shareSolutionsWithFriends,
          }}
        />
      </div>
    </div>
  );
}
