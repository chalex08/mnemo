// OWNED BY: Social session
import type { Metadata } from "next";
import { InboxIcon, SendIcon, TrophyIcon } from "lucide-react";

import { EmptyState, PageHeader } from "@/components/shared";
import { getCurrentUser } from "@/lib/auth";
import { getUserSettings } from "@/lib/settings";
import { listChallengesFor, reconcileChallengesFor } from "@/features/social/challenges";
import { NewChallengeButton } from "@/features/social/components/challenge-button";
import {
  ChallengeList,
  CompletedChallengeCard,
  IncomingChallengeCard,
  SentChallengeCard,
} from "@/features/social/components/challenges/challenge-cards";
import { ChallengeTabs } from "@/features/social/components/challenges/challenge-tabs";
import { isChallengeTab } from "@/features/social/components/challenges/constants";

export const metadata: Metadata = { title: "Challenges" };

export default async function ChallengesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getCurrentUser();
  const { tab } = await searchParams;
  // Self-healing: complete accepted challenges whose qualifying attempt was recorded without the hook.
  await reconcileChallengesFor(user.id);
  const [lists, settings] = await Promise.all([listChallengesFor(user.id), getUserSettings(user.id)]);

  const initialTab = isChallengeTab(tab) ? tab : "incoming";

  return (
    <>
      <PageHeader
        title="Challenges"
        description="Challenge friends to a problem and compare how you both did."
        actions={<NewChallengeButton />}
      />
      <ChallengeTabs
        initialTab={initialTab}
        counts={{ incoming: lists.incoming.length }}
        panels={{
          incoming: lists.incoming.length ? (
            <ChallengeList>
              {lists.incoming.map((c) => (
                <IncomingChallengeCard key={c.id} challenge={c} preferredLanguage={settings.preferredLanguage} />
              ))}
            </ChallengeList>
          ) : (
            <EmptyState
              icon={InboxIcon}
              title="No open challenges"
              description="When a friend challenges you to a problem, it shows up here."
            />
          ),
          sent: lists.sent.length ? (
            <ChallengeList>
              {lists.sent.map((c) => (
                <SentChallengeCard key={c.id} challenge={c} />
              ))}
            </ChallengeList>
          ) : (
            <EmptyState
              icon={SendIcon}
              title="You haven't challenged anyone yet"
              description="Use “New challenge” or the button on any problem page."
            />
          ),
          completed: lists.completed.length ? (
            <ChallengeList>
              {lists.completed.map((c) => (
                <CompletedChallengeCard key={c.id} challenge={c} />
              ))}
            </ChallengeList>
          ) : (
            <EmptyState
              icon={TrophyIcon}
              title="No completed challenges"
              description="Finished challenges show both results side by side."
            />
          ),
        }}
      />
    </>
  );
}
