"use client";

import { useEffect, useState } from "react";
import { Check, Loader2, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { checkUsernameAvailableAction } from "@/lib/auth/actions";
import { USERNAME_MAX, normalizeUsername, validateUsername } from "@/lib/auth/validation";

type Status =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "available" }
  | { kind: "error"; message: string };

/**
 * Username input with client-side rules and a debounced server availability
 * check. Submits as `name="username"`. `serverError` shows the action's error.
 */
export function UsernameField({
  defaultValue,
  currentUsername,
  serverError,
}: {
  defaultValue: string;
  /** The user's existing username (always "available"). */
  currentUsername?: string;
  serverError?: string;
}) {
  const [value, setValue] = useState(defaultValue);
  const [remote, setRemote] = useState<{ username: string; available: boolean; error?: string } | null>(
    null,
  );

  const username = normalizeUsername(value);
  const local = validateUsername(username);
  const needsRemoteCheck = Boolean(username) && username !== currentUsername && local.ok;

  useEffect(() => {
    if (!needsRemoteCheck) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await checkUsernameAvailableAction(username);
        if (!cancelled) setRemote({ username, ...res });
      } catch {
        // Network hiccup: the submit-time check still protects us.
      }
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [username, needsRemoteCheck]);

  let status: Status;
  if (!username || username === currentUsername) status = { kind: "idle" };
  else if (!local.ok) status = { kind: "error", message: local.error };
  else if (remote?.username !== username) status = { kind: "checking" };
  else if (remote.available) status = { kind: "available" };
  else status = { kind: "error", message: remote.error ?? "Unavailable." };

  const message = status.kind === "error" ? status.message : serverError;

  return (
    <div className="space-y-1.5">
      <Label htmlFor="username">Username</Label>
      <div className="relative">
        <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-muted-foreground">
          @
        </span>
        <Input
          id="username"
          name="username"
          value={value}
          onChange={(e) => setValue(e.target.value.toLowerCase())}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={USERNAME_MAX}
          required
          className="pl-7 pr-9"
          aria-invalid={Boolean(message) || undefined}
          aria-describedby="username-hint"
        />
        <span className="absolute inset-y-0 right-3 flex items-center">
          {status.kind === "checking" ? <Loader2 className="size-4 animate-spin text-muted-foreground" /> : null}
          {status.kind === "available" ? <Check className="size-4 text-emerald-500" aria-label="Available" /> : null}
          {status.kind === "error" ? <X className="size-4 text-destructive" aria-hidden /> : null}
        </span>
      </div>
      <p id="username-hint" className={message ? "text-sm text-destructive" : "text-xs text-muted-foreground"}>
        {message ??
          (status.kind === "available"
            ? "Available!"
            : "3–20 characters: lowercase letters, numbers and underscores.")}
      </p>
    </div>
  );
}
