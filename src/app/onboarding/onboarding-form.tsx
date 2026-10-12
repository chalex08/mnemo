"use client";

import { useActionState, useState } from "react";
import { Loader2 } from "lucide-react";
import { UserAvatar } from "@/components/shared/user-avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { LanguageSegmented } from "@/features/auth/language-segmented";
import { UsernameField } from "@/features/auth/username-field";
import { signOutAction } from "@/lib/auth/actions";
import type { Language } from "@/lib/language";
import { completeOnboardingAction, type OnboardingState } from "./actions";

type Defaults = {
  username: string;
  displayName: string;
  bio: string;
  avatarUrl: string | null;
  preferredLanguage: Language;
};

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="text-sm text-destructive">
      {message}
    </p>
  );
}

/** First-run profile form. */
export function OnboardingForm({ defaults }: { defaults: Defaults }) {
  const [state, formAction, pending] = useActionState<OnboardingState, FormData>(
    completeOnboardingAction,
    {},
  );
  const [displayName, setDisplayName] = useState(defaults.displayName);
  const [bio, setBio] = useState(defaults.bio);

  return (
    <Card>
      <form action={formAction}>
        <CardHeader className="text-center">
          <div className="mx-auto mb-2">
            <UserAvatar displayName={displayName || "?"} avatarUrl={defaults.avatarUrl} size="lg" />
          </div>
          <CardTitle role="heading" aria-level={1} className="text-xl">Welcome to Mnemo!</CardTitle>
          <CardDescription>Set up your profile — your friends will see this.</CardDescription>
        </CardHeader>

        <CardContent className="space-y-5">
          <UsernameField defaultValue={defaults.username} serverError={state.errors?.username} />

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

          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between">
              <Label htmlFor="bio">Bio</Label>
              <span className="text-xs text-muted-foreground">{bio.length}/280 · optional</span>
            </div>
            <Textarea
              id="bio"
              name="bio"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              maxLength={280}
              rows={3}
              placeholder="What are you preparing for?"
              aria-invalid={Boolean(state.errors?.bio) || undefined}
              aria-describedby="bio-error"
            />
            <FieldError id="bio-error" message={state.errors?.bio} />
          </div>

          <div className="space-y-1.5">
            <Label>Preferred language</Label>
            <div>
              <LanguageSegmented defaultValue={defaults.preferredLanguage} />
            </div>
            <p className="text-xs text-muted-foreground">You can switch any time from the top bar.</p>
            <FieldError id="lang-error" message={state.errors?.preferredLanguage} />
          </div>

          {state.message ? <p className="text-sm text-destructive">{state.message}</p> : null}
        </CardContent>

        <CardFooter className="mt-2 flex-col gap-2">
          <Button type="submit" size="lg" className="w-full" disabled={pending}>
            {pending ? <Loader2 className="animate-spin" /> : null}
            Start learning
          </Button>
        </CardFooter>
      </form>
      <form action={signOutAction} className="px-6 pb-2 text-center">
        <Button type="submit" variant="link" size="sm" className="text-muted-foreground">
          Sign out
        </Button>
      </form>
    </Card>
  );
}
