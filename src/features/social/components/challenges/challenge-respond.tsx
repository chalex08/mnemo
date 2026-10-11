"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckIcon, XIcon } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { respondToChallenge } from "../../actions/challenges";

/** Accept / Decline buttons for a pending incoming challenge. */
export function ChallengeRespondButtons({ challengeId, fromName }: { challengeId: string; fromName: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const respond = (accept: boolean) =>
    startTransition(async () => {
      try {
        await respondToChallenge(challengeId, accept);
        toast.success(accept ? `Challenge from ${fromName} accepted — good luck!` : "Challenge declined");
        router.refresh();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Something went wrong");
      }
    });

  return (
    <div className="flex gap-2">
      <Button size="sm" disabled={pending} onClick={() => respond(true)}>
        <CheckIcon /> Accept
      </Button>
      <Button size="sm" variant="outline" disabled={pending} onClick={() => respond(false)}>
        <XIcon /> Decline
      </Button>
    </div>
  );
}
