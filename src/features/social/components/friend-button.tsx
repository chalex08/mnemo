"use client";

import { useState, useTransition } from "react";
import { CheckIcon, ClockIcon, UserCheckIcon, UserMinusIcon, UserPlusIcon, XIcon } from "lucide-react";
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
import { cancelRequest, respondToRequest, sendFriendRequest, unfriend } from "../actions/friends";
import type { FriendStatus } from "../friends";

export type FriendButtonProps = {
  userId: string;
  displayName: string;
  status: FriendStatus;
  size?: "sm" | "default";
  className?: string;
};

/**
 * Friend status control: Add friend / Requested (cancel) / Accept + Decline / Friends (unfriend).
 * Renders nothing on your own profile.
 */
export function FriendButton({ userId, displayName, status: initial, size = "sm", className }: FriendButtonProps) {
  const [status, setStatus] = useState(initial);
  const [prevInitial, setPrevInitial] = useState(initial);
  const [pending, startTransition] = useTransition();
  // Resync when the server re-renders with a new status (e.g. after revalidation).
  if (prevInitial.kind !== initial.kind || ("friendshipId" in prevInitial ? prevInitial.friendshipId : null) !== ("friendshipId" in initial ? initial.friendshipId : null)) {
    setPrevInitial(initial);
    setStatus(initial);
  }

  const run = (fn: () => Promise<FriendStatus>, success?: string) =>
    startTransition(async () => {
      try {
        setStatus(await fn());
        if (success) toast.success(success);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Something went wrong");
      }
    });

  switch (status.kind) {
    case "self":
      return null;
    case "none":
      return (
        <Button size={size} className={className} disabled={pending} onClick={() => run(() => sendFriendRequest(userId), "Friend request sent")}>
          <UserPlusIcon /> Add friend
        </Button>
      );
    case "outgoing": {
      const friendshipId = status.friendshipId;
      return (
        <Button
          size={size}
          variant="outline"
          className={className}
          disabled={pending}
          title="Cancel request"
          aria-label="Requested — cancel request"
          onClick={() => run(() => cancelRequest(friendshipId), "Request cancelled")}
        >
          <ClockIcon /> Requested
        </Button>
      );
    }
    case "incoming": {
      const friendshipId = status.friendshipId;
      return (
        <div className={className ? `flex gap-2 ${className}` : "flex gap-2"}>
          <Button size={size} disabled={pending} onClick={() => run(() => respondToRequest(friendshipId, true), `You and ${displayName} are now friends`)}>
            <CheckIcon /> Accept
          </Button>
          <Button size={size} variant="outline" disabled={pending} onClick={() => run(() => respondToRequest(friendshipId, false))}>
            <XIcon /> Decline
          </Button>
        </div>
      );
    }
    case "friends":
      return (
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button size={size} variant="secondary" className={className} disabled={pending}>
              <UserCheckIcon /> Friends
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Unfriend {displayName}?</AlertDialogTitle>
              <AlertDialogDescription>
                You&apos;ll stop seeing each other&apos;s stats and activity. You can send a new request later.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep</AlertDialogCancel>
              <AlertDialogAction onClick={() => run(() => unfriend(userId), `Unfriended ${displayName}`)}>
                <UserMinusIcon /> Unfriend
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      );
  }
}
