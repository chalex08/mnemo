// OWNED BY: Problems session
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon, ExternalLinkIcon } from "lucide-react";

import { DifficultyBadge, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { AttemptFlow } from "@/features/problems/attempt/attempt-flow";
import { DEFAULT_TIMER_MINUTES } from "@/features/problems/attempt-logic";
import { getLanguageStatuses, getMyAttempts, getProblemBySlug } from "@/features/problems/detail-queries";
import { AttemptHistory } from "@/features/problems/detail/attempt-history";
import { FriendSolutionsList } from "@/features/problems/detail/friends-panel";
import { FriendsLocked } from "@/features/problems/detail/friends-locked";
import { HidePatterns } from "@/features/problems/detail/hide-patterns";
import { LanguageStatusSummary } from "@/features/problems/detail/language-status";
import { getFriendSolutions } from "@/features/problems/friends";
import { getChallengeBanner } from "@/features/social/challenges";
import { ChallengeButton } from "@/features/social/components/challenge-button";
import { ChallengeBanner } from "@/features/social/components/challenges/challenge-banner";
import { getCurrentUser } from "@/lib/auth";
import { isLanguage } from "@/lib/language";
import { getUserSettings } from "@/lib/settings";

type SearchParams = { language?: string | string[]; challenge?: string | string[]; from?: string | string[] };
type Props = { params: Promise<{ slug: string }>; searchParams: Promise<SearchParams> };

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const problem = await getProblemBySlug(slug);
  return { title: problem?.title ?? "Problem" };
}

export default async function ProblemDetailPage({ params, searchParams }: Props) {
  const user = await getCurrentUser();
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const problem = await getProblemBySlug(slug);
  if (!problem) notFound();

  const challengeId = first(sp.challenge);
  const [settings, myAttempts, challenge] = await Promise.all([
    getUserSettings(user.id),
    getMyAttempts(user.id, problem.id, 50),
    challengeId ? getChallengeBanner(user.id, challengeId, problem.id) : Promise.resolve(null),
  ]);
  // ?language= from the entry point; an open challenge with a required language wins. Without
  // either, the attempt follows the global language (undefined here).
  const requested = first(sp.language);
  const openChallengeLanguage =
    challenge && (challenge.status === "pending" || challenge.status === "accepted") ? challenge.language : null;
  const initialLanguage = openChallengeLanguage ?? (isLanguage(requested) ? requested : undefined);
  const fromToday = first(sp.from) === "today";
  const now = new Date();
  const hasAttempted = myAttempts.length > 0;
  const [statuses, friendSolutions] = await Promise.all([
    getLanguageStatuses(user.id, problem.id, myAttempts, now),
    // Friend data is only loaded (and sent to the client) after my own first attempt.
    hasAttempted ? getFriendSolutions(user.id, problem.id) : Promise.resolve([]),
  ]);

  return (
    <>
      <PageHeader
        title={problem.title}
        description={<DifficultyBadge difficulty={problem.difficulty} />}
        actions={
          <>
            {fromToday ? (
              <Button asChild variant="ghost" size="sm">
                <Link href="/today">
                  <ArrowLeftIcon data-icon="inline-start" aria-hidden />
                  Back to Today
                </Link>
              </Button>
            ) : null}
            <ChallengeButton problemId={problem.id} />
            <Button asChild variant="outline" size="sm">
              <a href={problem.url} target="_blank" rel="noopener noreferrer">
                Open on LeetCode
                <ExternalLinkIcon data-icon="inline-end" aria-hidden />
              </a>
            </Button>
          </>
        }
      />
      {challenge ? <ChallengeBanner challenge={challenge} /> : null}
      <div className="mb-6 space-y-3">
        {problem.summary ? <p className="max-w-prose text-sm text-pretty">{problem.summary}</p> : null}
        <HidePatterns patterns={problem.patterns} />
      </div>

      <AttemptFlow
        // Remount only when the URL's ?language changes (following another link to this page). Not on
        // the challenge's language: saving can complete the challenge, and a remount would drop the results.
        key={`${problem.id}:${isLanguage(requested) ? requested : "global"}`}
        initialLanguage={initialLanguage}
        problem={{
          id: problem.id,
          url: problem.url,
          patterns: problem.patterns.map((p) => ({ id: p.id, name: p.name })),
        }}
        statuses={{
          cpp: { attemptCount: statuses.cpp.attemptCount, due: statuses.cpp.due, solved: statuses.cpp.solved },
          python: {
            attemptCount: statuses.python.attemptCount,
            due: statuses.python.due,
            solved: statuses.python.solved,
          },
        }}
        timerMinutes={settings.problemTimerMinutes || DEFAULT_TIMER_MINUTES}
      >
        <section className="space-y-3" aria-labelledby="history-heading">
          <h2 id="history-heading" className="text-lg font-semibold">
            My attempts
          </h2>
          <LanguageStatusSummary statuses={statuses} now={now} />
          <AttemptHistory attempts={myAttempts} />
        </section>
        <section className="space-y-3" aria-labelledby="friends-heading">
          <h2 id="friends-heading" className="text-lg font-semibold">
            Friends&apos; solutions
          </h2>
          {hasAttempted ? (
            <FriendSolutionsList
              solutions={friendSolutions.map((f) => ({
                attemptId: f.attemptId,
                username: f.username,
                displayName: f.displayName,
                avatarUrl: f.avatarUrl,
                language: f.language,
                outcome: f.outcome,
                durationSeconds: f.durationSeconds,
                keyInsight: f.keyInsight,
              }))}
            />
          ) : (
            <FriendsLocked />
          )}
        </section>
      </AttemptFlow>
    </>
  );
}
