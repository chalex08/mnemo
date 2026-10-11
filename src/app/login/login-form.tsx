"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { Loader2, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import {
  signInWithEmailAction,
  signInWithGitHubAction,
  type EmailSignInState,
} from "@/lib/auth/actions";

function GitHubIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-4" fill="currentColor">
      <path d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.53-1.33-1.28-1.69-1.28-1.69-1.05-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.04 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.58.23 2.75.11 3.04.74.81 1.19 1.83 1.19 3.09 0 4.41-2.69 5.38-5.25 5.67.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5Z" />
    </svg>
  );
}

function GitHubButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" size="lg" className="w-full" disabled={pending}>
      {pending ? <Loader2 className="animate-spin" /> : <GitHubIcon />}
      Continue with GitHub
    </Button>
  );
}

const initialState: EmailSignInState = { status: "idle" };

/** GitHub OAuth button + magic-link email form. */
export function LoginForm({ next }: { next: string }) {
  const [state, sendLink, pending] = useActionState(
    (_prev: EmailSignInState, formData: FormData) => signInWithEmailAction(formData),
    initialState,
  );

  return (
    <div className="space-y-4">
      <form action={signInWithGitHubAction}>
        <input type="hidden" name="next" value={next} />
        <GitHubButton />
      </form>

      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <Separator className="flex-1" />
        or
        <Separator className="flex-1" />
      </div>

      {state.status === "sent" ? (
        <div className="space-y-2 rounded-lg border bg-muted/40 p-4 text-center" role="status">
          <Mail className="mx-auto size-6 text-primary" />
          <p className="font-medium">Check your email</p>
          <p className="text-sm text-muted-foreground text-pretty">
            We sent a sign-in link to <span className="font-medium text-foreground">{state.email}</span>.
            Open it in this browser.
          </p>
        </div>
      ) : (
        <form action={sendLink} className="space-y-3">
          <input type="hidden" name="next" value={next} />
          <div className="space-y-1.5">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              required
              aria-invalid={state.status === "error" || undefined}
              aria-describedby={state.status === "error" ? "email-error" : undefined}
            />
            {state.status === "error" ? (
              <p id="email-error" className="text-sm text-destructive">
                {state.message}
              </p>
            ) : null}
          </div>
          <Button type="submit" variant="outline" size="lg" className="w-full" disabled={pending}>
            {pending ? <Loader2 className="animate-spin" /> : <Mail />}
            Email me a sign-in link
          </Button>
        </form>
      )}
    </div>
  );
}
