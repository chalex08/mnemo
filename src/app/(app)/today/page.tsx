// OWNED BY: Today / review queue session
import type { Metadata } from "next";
import { PartyPopperIcon } from "lucide-react";
import { after } from "next/server";

import { EmptyState, PageHeader } from "@/components/shared";
import { getCurrentUser } from "@/lib/auth";
import { getUserSettings } from "@/lib/settings";
import { postStreakMilestone } from "@/features/dashboard/milestones";
import { getStreak } from "@/features/dashboard/queries";
import { ChallengesCallout } from "@/features/review/components/challenges-callout";
import { LanguageFilter } from "@/features/review/components/language-filter";
import { ReviewQueue, ReviewQueueProvider, TodaySummary } from "@/features/review/components/review-queue";
import { SessionBuilder } from "@/features/review/components/session-builder";
import { TimeZoneSync } from "@/features/review/components/time-zone-sync";
import { getPatternOptions, getPendingChallengeCount, getTodayQueue } from "@/features/review/queries";
import { getRequestTimeZone } from "@/features/review/timezone";

export const metadata: Metadata = { title: "Today" };

type SearchParams = Record<string, string | string[] | undefined>;

export default async function TodayPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const [user, params, timeZone] = await Promise.all([getCurrentUser(), searchParams, getRequestTimeZone()]);
  const settings = await getUserSettings(user.id);
  const both = params.languages === "both";
  const language = both ? "both" : settings.preferredLanguage;

  // getTodayQueue runs up to 4 queries at once; keep the rest in a second batch (see CR-R05).
  const queue = await getTodayQueue(user.id, { language, timeZone, newFlashcardsPerDay: settings.newFlashcardsPerDay });
  const [pendingChallenges, patternOptions] = await Promise.all([
    getPendingChallengeCount(user.id),
    getPatternOptions(),
  ]);
  const empty = queue.counts.total === 0;

  // Streak milestones (7/30/100 days) are posted from /today and /dashboard, whichever is opened first.
  after(async () => {
    try {
      const streak = await getStreak(user.id, timeZone);
      await postStreakMilestone(user.id, streak.current);
    } catch (error) {
      console.error("streak milestone check failed", error);
    }
  });

  return (
    <>
      <PageHeader
        title="Today"
        description="Everything due today in one queue."
        actions={
          <LanguageFilter globalLanguage={settings.preferredLanguage} both={both} searchParams={params} />
        }
      />
      <TimeZoneSync serverTimeZone={timeZone} />
      <div className="space-y-6">
        <ChallengesCallout count={pendingChallenges} />
        <ReviewQueueProvider key={`${queue.language}:${queue.dayStart}`} queue={queue}>
          {empty ? (
            <EmptyState
              icon={PartyPopperIcon}
              title="You're all caught up"
              description="Nothing is due today. Come back tomorrow, or learn something new."
            />
          ) : (
            <TodaySummary />
          )}
          <SessionBuilder userId={user.id} patterns={patternOptions} />
          {empty ? null : <ReviewQueue patterns={patternOptions} />}
        </ReviewQueueProvider>
      </div>
    </>
  );
}
