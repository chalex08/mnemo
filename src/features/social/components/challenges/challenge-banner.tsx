import Link from "next/link";
import { CheckCircle2Icon, SwordsIcon } from "lucide-react";

import { LanguageBadge } from "@/components/shared";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { ChallengeBannerData } from "../../challenges";
import { ChallengeRespondButtons } from "./challenge-respond";

/**
 * Shown on /problems/[slug]?challenge=<id> when that challenge is addressed to the viewer.
 * Pending challenges can be accepted right here; only solves started after accepting count.
 */
export function ChallengeBanner({ challenge }: { challenge: ChallengeBannerData }) {
  const from = (
    <Link href={`/u/${encodeURIComponent(challenge.from.username)}`} className="font-medium underline-offset-2 hover:underline">
      {challenge.from.displayName}
    </Link>
  );
  const language = challenge.language ? (
    <>
      in <LanguageBadge language={challenge.language} />
    </>
  ) : (
    "in either language"
  );

  if (challenge.status === "completed") {
    return (
      <Alert className="mb-6" data-testid="challenge-banner">
        <CheckCircle2Icon aria-hidden />
        <AlertTitle>Challenge completed</AlertTitle>
        <AlertDescription>You already completed {from}&rsquo;s challenge for this problem.</AlertDescription>
      </Alert>
    );
  }
  if (challenge.status === "declined") {
    return (
      <Alert className="mb-6" data-testid="challenge-banner">
        <SwordsIcon aria-hidden />
        <AlertTitle>Challenge declined</AlertTitle>
        <AlertDescription>You declined {from}&rsquo;s challenge. You can still practise the problem.</AlertDescription>
      </Alert>
    );
  }
  return (
    <Alert className="mb-6 border-primary/40" data-testid="challenge-banner">
      <SwordsIcon aria-hidden />
      <AlertTitle>
        {from} challenged you to solve this {language}
      </AlertTitle>
      <AlertDescription className="space-y-2">
        {challenge.message ? <p className="italic">&ldquo;{challenge.message}&rdquo;</p> : null}
        {challenge.status === "pending" ? (
          <>
            <p>Accept it first: only a solve you start after accepting counts.</p>
            <ChallengeRespondButtons challengeId={challenge.id} fromName={challenge.from.displayName} />
          </>
        ) : (
          <p>
            Accepted. Solve it (clean or with hints) to complete the challenge.{" "}
            <Button asChild variant="link" size="sm" className="h-auto p-0">
              <Link href="/challenges">All challenges</Link>
            </Button>
          </p>
        )}
      </AlertDescription>
    </Alert>
  );
}
