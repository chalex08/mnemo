"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { Check, Copy, Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  createInviteAction,
  removeMemberAction,
  revokeInviteAction,
  type AdminActionResult,
  type CreateInviteState,
} from "./actions";

/** Copies `value` to the clipboard with brief feedback. */
export function CopyButton({ value, label = "Copy link" }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          toast.error("Couldn't copy — select the link and copy it manually.");
        }
      }}
    >
      {copied ? <Check /> : <Copy />}
      {copied ? "Copied" : label}
    </Button>
  );
}

function ConfirmButton({
  trigger,
  title,
  description,
  confirmLabel,
  successMessage,
  run,
}: {
  trigger: string;
  title: string;
  description: string;
  confirmLabel: string;
  successMessage: string;
  run: () => Promise<AdminActionResult>;
}) {
  const [pending, startTransition] = useTransition();
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="destructive" size="sm" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" /> : null}
          {trigger}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={() =>
              startTransition(async () => {
                const res = await run();
                if (res.ok) toast.success(successMessage);
                else toast.error(res.error);
              })
            }
          >
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function RevokeInviteButton({ inviteId }: { inviteId: string }) {
  return (
    <ConfirmButton
      trigger="Revoke"
      title="Revoke this invite?"
      description="The link will stop working immediately. This can't be undone, but you can always create a new invite."
      confirmLabel="Revoke invite"
      successMessage="Invite revoked"
      run={() => revokeInviteAction(inviteId)}
    />
  );
}

export function RemoveMemberButton({ userId, displayName }: { userId: string; displayName: string }) {
  return (
    <ConfirmButton
      trigger="Remove"
      title={`Remove ${displayName}?`}
      description="This permanently deletes their profile and all of their Mnemo data (reviews, attempts, friendships, activity). They'll need a new invite to rejoin."
      confirmLabel="Remove member"
      successMessage={`${displayName} was removed`}
      run={() => removeMemberAction(userId)}
    />
  );
}

/** Create-invite form; shows the new link with a copy button. */
export function CreateInviteForm() {
  const [state, formAction, pending] = useActionState<CreateInviteState, FormData>(createInviteAction, {});
  const e = state.errors ?? {};

  useEffect(() => {
    if (state.link) toast.success("Invite created");
  }, [state.link, state.createdAt]);

  return (
    <div className="space-y-4">
      <form action={formAction} className="grid gap-4 sm:grid-cols-[1fr_1fr_8rem_auto] sm:items-end">
        <div className="space-y-1.5">
          <Label htmlFor="note">Note</Label>
          <Input id="note" name="note" maxLength={200} placeholder="For Sam from climbing" aria-invalid={Boolean(e.note) || undefined} />
          {e.note ? <p className="text-sm text-destructive">{e.note}</p> : null}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="email">Lock to email (optional)</Label>
          <Input id="email" name="email" type="email" placeholder="sam@example.com" aria-invalid={Boolean(e.email) || undefined} />
          {e.email ? <p className="text-sm text-destructive">{e.email}</p> : null}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="expiresInDays">Expires (days)</Label>
          <Input
            id="expiresInDays"
            name="expiresInDays"
            type="number"
            min={1}
            max={90}
            step={1}
            defaultValue={14}
            aria-invalid={Boolean(e.expiresInDays) || undefined}
          />
          {e.expiresInDays ? <p className="text-sm text-destructive">{e.expiresInDays}</p> : null}
        </div>
        <Button type="submit" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" /> : null}
          Create invite
        </Button>
      </form>

      {state.link ? (
        <div className="flex flex-col gap-2 rounded-lg border bg-muted/40 p-3 sm:flex-row sm:items-center">
          <code className="min-w-0 flex-1 truncate text-sm" title={state.link}>
            {state.link}
          </code>
          <CopyButton value={state.link} />
        </div>
      ) : null}
    </div>
  );
}
