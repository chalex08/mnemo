import { LockIcon } from "lucide-react";

/** Shown instead of friends' solutions until I've attempted the problem. Server-safe. */
export function FriendsLocked() {
  return (
    <div
      className="flex items-start gap-3 rounded-xl border border-dashed p-4 text-sm text-muted-foreground"
      data-testid="friends-locked"
    >
      <LockIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <p className="text-pretty">
        Friends&apos; solutions unlock after you submit your own attempt — no peeking.
      </p>
    </div>
  );
}
