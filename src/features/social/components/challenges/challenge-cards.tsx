import Link from "next/link";
import { ArrowRightIcon } from "lucide-react";

import { DifficultyBadge, formatDuration, LanguageBadge, UserLink } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Language } from "@/lib/language";
import { problemHref } from "@/lib/links";
import { cn } from "@/lib/utils";
import type { ChallengeStatus } from "@/types";
import type { ChallengeAttemptSummary, ChallengeListItem, CompletedChallengeItem } from "../../challenges";
import type { MemberSummary } from "../../friends";
import { ChallengeRespondButtons } from "./challenge-respond";
import { OUTCOME_LABELS } from "./constants";

const dateFormat = new Intl.DateTimeFormat("en", { month: "short", day: "numeric" });

const STATUS_LABELS: Record<ChallengeStatus, string> = {
  pending: "Pending",
  accepted: "Accepted",
  completed: "Completed",
  declined: "Declined",
};

const STATUS_VARIANTS: Record<ChallengeStatus, React.ComponentProps<typeof Badge>["variant"]> = {
  pending: "outline",
  accepted: "secondary",
  completed: "default",
  declined: "destructive",
};

/** Problem page link for solving a challenge (the problems feature reads ?language and ?challenge). */
export function solveHref(challenge: Pick<ChallengeListItem, "id" | "language" | "problem">, fallback: Language) {
  return problemHref(challenge.problem.slug, { language: challenge.language ?? fallback, challengeId: challenge.id });
}

function Member({ member, size = "sm" }: { member: MemberSummary; size?: "xs" | "sm" }) {
  return (
    <UserLink
      username={member.username}
      displayName={member.displayName}
      avatarUrl={member.avatarUrl}
      size={size}
      className="min-w-0"
    />
  );
}

function ChallengeDetails({ challenge }: { challenge: ChallengeListItem }) {
  return (
    <div className="grid min-w-0 gap-1.5">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span className="min-w-0 font-medium break-words">{challenge.problem.title}</span>
        <DifficultyBadge difficulty={challenge.problem.difficulty} />
        {challenge.language ? (
          <LanguageBadge language={challenge.language} />
        ) : (
          <Badge variant="outline">Either language</Badge>
        )}
      </div>
      {challenge.message ? (
        <p className="text-sm break-words text-muted-foreground italic">&ldquo;{challenge.message}&rdquo;</p>
      ) : null}
    </div>
  );
}

function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return <li className={cn("grid gap-3 rounded-xl border bg-card p-4 text-card-foreground", className)}>{children}</li>;
}

export function ChallengeList({ children }: { children: React.ReactNode }) {
  return <ul className="grid gap-3">{children}</ul>;
}

export function IncomingChallengeCard({
  challenge,
  preferredLanguage,
}: {
  challenge: ChallengeListItem;
  preferredLanguage: Language;
}) {
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <div className="flex min-w-0 items-center gap-1.5">
          <Member member={challenge.from} />
          <span className="text-muted-foreground">challenged you</span>
        </div>
        <span className="text-xs text-muted-foreground">{dateFormat.format(challenge.createdAt)}</span>
      </div>
      <ChallengeDetails challenge={challenge} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        {challenge.status === "pending" ? (
          <>
            <ChallengeRespondButtons challengeId={challenge.id} fromName={challenge.from.displayName} />
            <Button asChild size="sm" variant="ghost">
              <Link href={solveHref(challenge, preferredLanguage)}>View problem</Link>
            </Button>
          </>
        ) : (
          <>
            <Badge variant="secondary">Accepted</Badge>
            <Button asChild size="sm">
              <Link href={solveHref(challenge, preferredLanguage)}>
                Solve it <ArrowRightIcon />
              </Link>
            </Button>
          </>
        )}
      </div>
    </Card>
  );
}

export function SentChallengeCard({ challenge }: { challenge: ChallengeListItem }) {
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="text-muted-foreground">To</span>
          <Member member={challenge.to} />
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">{dateFormat.format(challenge.createdAt)}</span>
          <Badge variant={STATUS_VARIANTS[challenge.status]}>{STATUS_LABELS[challenge.status]}</Badge>
        </div>
      </div>
      <ChallengeDetails challenge={challenge} />
    </Card>
  );
}

function AttemptColumn({
  member,
  role,
  attempt,
}: {
  member: MemberSummary;
  role: string;
  attempt: ChallengeAttemptSummary | null;
}) {
  return (
    <div className="grid min-w-0 content-start gap-1.5 rounded-lg bg-muted/40 p-2.5 sm:p-3">
      <span className="text-xs text-muted-foreground uppercase">{role}</span>
      <Member member={member} size="xs" />
      {attempt ? (
        <>
          <span className="text-sm font-medium">{OUTCOME_LABELS[attempt.outcome]}</span>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-sm tabular-nums">{formatDuration(attempt.durationSeconds)}</span>
            <LanguageBadge language={attempt.language} />
          </div>
        </>
      ) : (
        <span className="text-sm text-muted-foreground">No attempt yet</span>
      )}
    </div>
  );
}

export function CompletedChallengeCard({ challenge }: { challenge: CompletedChallengeItem }) {
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="text-muted-foreground">
          {challenge.direction === "incoming" ? "You completed a challenge" : `${challenge.to.displayName} completed your challenge`}
        </span>
        {challenge.completedAt ? (
          <span className="text-xs text-muted-foreground">{dateFormat.format(challenge.completedAt)}</span>
        ) : null}
      </div>
      <ChallengeDetails challenge={challenge} />
      <div className="grid grid-cols-2 gap-2">
        <AttemptColumn member={challenge.from} role="Challenger" attempt={challenge.challengerAttempt} />
        <AttemptColumn member={challenge.to} role="Challenged" attempt={challenge.recipientAttempt} />
      </div>
    </Card>
  );
}
