"use client";

import { useActionState, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { UserAvatar } from "@/components/shared/user-avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { LanguageSegmented } from "@/features/auth/language-segmented";
import { UsernameField } from "@/features/auth/username-field";
import type { Language } from "@/lib/language";
import { updatePreferencesAction, updateProfileAction, type SettingsFormState } from "./actions";

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="text-sm text-destructive">
      {message}
    </p>
  );
}

/** Toasts once per successful save / failed validation. */
function useSaveToast(state: SettingsFormState, label: string) {
  useEffect(() => {
    if (state.ok && state.savedAt) toast.success(`${label} saved`);
    else if (state.ok === false) toast.error("Please fix the highlighted fields.");
  }, [state, label]);
}

function SaveButton({ pending }: { pending: boolean }) {
  return (
    <Button type="submit" disabled={pending}>
      {pending ? <Loader2 className="animate-spin" /> : null}
      Save
    </Button>
  );
}

export function ProfileForm({
  profile,
}: {
  profile: { username: string; displayName: string; bio: string; avatarUrl: string | null; avatarOverride: string };
}) {
  const [state, formAction, pending] = useActionState(updateProfileAction, {});
  useSaveToast(state, "Profile");
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [bio, setBio] = useState(profile.bio);
  const [avatarOverride, setAvatarOverride] = useState(profile.avatarOverride);
  const previewUrl = /^https?:\/\/\S+$/i.test(avatarOverride) ? avatarOverride : profile.avatarUrl;

  return (
    <Card>
      <form action={formAction}>
        <CardHeader>
          <CardTitle>Profile</CardTitle>
          <CardDescription>How friends see you around Mnemo.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex items-center gap-4">
            <UserAvatar displayName={displayName || "?"} avatarUrl={previewUrl} size="lg" />
            <div className="min-w-0">
              <p className="truncate font-medium">{displayName || "—"}</p>
              <p className="truncate text-sm text-muted-foreground">@{profile.username}</p>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="displayName">Display name</Label>
            <Input
              id="displayName"
              name="displayName"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={50}
              required
              aria-invalid={Boolean(state.errors?.displayName) || undefined}
              aria-describedby="displayName-error"
            />
            <FieldError id="displayName-error" message={state.errors?.displayName} />
          </div>

          <UsernameField
            defaultValue={profile.username}
            currentUsername={profile.username}
            serverError={state.errors?.username}
          />

          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between">
              <Label htmlFor="bio">Bio</Label>
              <span className="text-xs text-muted-foreground">{bio.length}/280</span>
            </div>
            <Textarea
              id="bio"
              name="bio"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              maxLength={280}
              rows={3}
              aria-invalid={Boolean(state.errors?.bio) || undefined}
              aria-describedby="bio-error"
            />
            <FieldError id="bio-error" message={state.errors?.bio} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="avatarUrl">Avatar URL</Label>
            <Input
              id="avatarUrl"
              name="avatarUrl"
              type="url"
              inputMode="url"
              value={avatarOverride}
              onChange={(e) => setAvatarOverride(e.target.value)}
              placeholder="https://…"
              aria-invalid={Boolean(state.errors?.avatarUrl) || undefined}
              aria-describedby="avatarUrl-hint"
            />
            {state.errors?.avatarUrl ? (
              <FieldError id="avatarUrl-hint" message={state.errors.avatarUrl} />
            ) : (
              <p id="avatarUrl-hint" className="text-xs text-muted-foreground">
                Optional. Leave blank to use your GitHub avatar (or initials).
              </p>
            )}
          </div>
        </CardContent>
        <CardFooter className="mt-2 justify-end">
          <SaveButton pending={pending} />
        </CardFooter>
      </form>
    </Card>
  );
}

type Prefs = {
  preferredLanguage: Language;
  weeklyHoursTarget: number;
  newFlashcardsPerDay: number;
  problemTimerMinutes: number;
  shareSolutionsWithFriends: boolean;
};

function NumberField({
  id,
  label,
  hint,
  defaultValue,
  min,
  max,
  error,
}: {
  id: keyof Prefs;
  label: string;
  hint: string;
  defaultValue: number;
  min: number;
  max: number;
  error?: string;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        name={id}
        type="number"
        inputMode="numeric"
        defaultValue={defaultValue}
        min={min}
        max={max}
        step={1}
        required
        className="max-w-32"
        aria-invalid={Boolean(error) || undefined}
        aria-describedby={`${id}-hint`}
      />
      {error ? (
        <FieldError id={`${id}-hint`} message={error} />
      ) : (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  );
}

export function PreferencesForm({ settings }: { settings: Prefs }) {
  const [state, formAction, pending] = useActionState(updatePreferencesAction, {});
  useSaveToast(state, "Preferences");
  const e = state.errors ?? {};

  return (
    <Card>
      <form action={formAction}>
        <CardHeader>
          <CardTitle>Preferences</CardTitle>
          <CardDescription>Tune your study plan.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="space-y-1.5">
            <Label>Preferred language</Label>
            <div>
              <LanguageSegmented defaultValue={settings.preferredLanguage} />
            </div>
            <FieldError id="preferredLanguage-error" message={e.preferredLanguage} />
          </div>
          <div className="grid gap-5 sm:grid-cols-3">
            <NumberField
              id="weeklyHoursTarget"
              label="Weekly hours"
              hint="Study target per week (1–80)."
              defaultValue={settings.weeklyHoursTarget}
              min={1}
              max={80}
              error={e.weeklyHoursTarget}
            />
            <NumberField
              id="newFlashcardsPerDay"
              label="New cards / day"
              hint="New flashcards introduced daily (0–200)."
              defaultValue={settings.newFlashcardsPerDay}
              min={0}
              max={200}
              error={e.newFlashcardsPerDay}
            />
            <NumberField
              id="problemTimerMinutes"
              label="Problem timer"
              hint="Minutes per problem (5–180)."
              defaultValue={settings.problemTimerMinutes}
              min={5}
              max={180}
              error={e.problemTimerMinutes}
            />
          </div>
          <div className="flex items-start justify-between gap-4 rounded-lg border p-3">
            <div className="space-y-0.5">
              <Label htmlFor="shareSolutionsWithFriends">Share solutions with friends</Label>
              <p className="text-xs text-muted-foreground">Friends can see your code on problems you&apos;ve solved.</p>
            </div>
            <Switch
              id="shareSolutionsWithFriends"
              name="shareSolutionsWithFriends"
              defaultChecked={settings.shareSolutionsWithFriends}
            />
          </div>
        </CardContent>
        <CardFooter className="mt-2 justify-end">
          <SaveButton pending={pending} />
        </CardFooter>
      </form>
    </Card>
  );
}
