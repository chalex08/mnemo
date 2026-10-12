// OWNED BY: Social session
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CalendarIcon, ClockIcon, FlameIcon, LockIcon, TrophyIcon } from "lucide-react";

import { EmptyState, LanguageBadge, UserAvatar } from "@/components/shared";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentUser } from "@/lib/auth";
import { canViewUserData } from "@/lib/social";
import { FriendButton } from "@/features/social/components/friend-button";
import { FeedList } from "@/features/social/components/feed";
import { MasteryHeatmap } from "@/features/social/components/profile/mastery-heatmap";
import { SolvedProblems } from "@/features/social/components/profile/solved-problems";
import { getFeedPage } from "@/features/social/feed/queries";
import { getFriendStatus } from "@/features/social/friends";
import { computeMasteryForUsers } from "@/features/social/mastery";
import { countMastered } from "@/features/social/mastery-core";
import { getProfileByUsername, getSolvedProblems, sharesSolutions } from "@/features/social/profile/queries";
import { getUserStats } from "@/features/social/stats";
import { formatHours } from "@/features/social/stats-core";
import { SprintStatsSummary } from "@/features/sprints/components/stats-panels";
import { getSprintStats } from "@/features/sprints/stats";

type Params = { params: Promise<{ username: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { username } = await params;
  return { title: `@${decodeURIComponent(username)}` };
}

function Stat({ icon: Icon, label, value, children }: { icon: React.ElementType; label: string; value: React.ReactNode; children?: React.ReactNode }) {
  return (
    <Card size="sm">
      <CardContent className="space-y-1">
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Icon className="size-3.5" aria-hidden /> {label}
        </p>
        <p className="text-xl font-semibold tabular-nums">{value}</p>
        {children}
      </CardContent>
    </Card>
  );
}

export default async function UserProfilePage({ params }: Params) {
  const user = await getCurrentUser();
  const { username } = await params;
  const profile = await getProfileByUsername(decodeURIComponent(username));
  if (!profile) notFound();

  const isSelf = profile.userId === user.id;
  const [status, canView] = await Promise.all([
    getFriendStatus(user.id, profile.userId),
    canViewUserData(user.id, profile.userId),
  ]);
  const joined = profile.createdAt.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

  const header = (
    <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start">
      <UserAvatar displayName={profile.displayName} avatarUrl={profile.avatarUrl} size="xl" />
      <div className="min-w-0 flex-1 space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight break-words">{profile.displayName}</h1>
        <p className="text-sm text-muted-foreground">@{profile.username}</p>
        {profile.bio ? <p className="text-sm text-pretty whitespace-pre-line">{profile.bio}</p> : null}
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <CalendarIcon className="size-3.5" aria-hidden /> Joined {joined}
        </p>
      </div>
      {!isSelf ? <FriendButton userId={profile.userId} displayName={profile.displayName} status={status} /> : null}
    </header>
  );

  if (!canView) {
    return (
      <div className="mx-auto w-full max-w-4xl">
        {header}
        <EmptyState
          icon={LockIcon}
          title={`Only ${profile.displayName}'s friends can see their progress`}
          description={status.kind === "outgoing" ? "Your friend request is pending." : "Add them as a friend to see stats, mastery and activity."}
        />
      </div>
    );
  }

  const masteryIds = isSelf ? [profile.userId] : [profile.userId, user.id];
  // Everything below is behind the canViewUserData gate above.
  const [statsMap, masteryMap, solved, shares, feed, sprintStats] = await Promise.all([
    getUserStats([profile.userId]),
    computeMasteryForUsers(masteryIds),
    getSolvedProblems(profile.userId),
    isSelf ? Promise.resolve(true) : sharesSolutions(profile.userId),
    getFeedPage(user.id, { userIds: [profile.userId], limit: 10 }),
    getSprintStats(profile.userId),
  ]);
  const stats = statsMap.get(profile.userId)!;
  const mastery = masteryMap.get(profile.userId) ?? [];
  const viewerMastery = isSelf ? undefined : masteryMap.get(user.id);

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      {header}

      <section aria-label="Stats" className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat icon={FlameIcon} label="Current streak" value={`${stats.currentStreak} ${stats.currentStreak === 1 ? "day" : "days"}`} />
        <Stat icon={ClockIcon} label="This week" value={formatHours(stats.minutesThisWeek)} />
        <Stat icon={TrophyIcon} label="Problems solved" value={stats.solvedAllTime.all}>
          <div className="flex flex-wrap gap-1">
            <span className="inline-flex items-center gap-1 text-xs">
              <LanguageBadge language="cpp" /> {stats.solvedAllTime.cpp}
            </span>
            <span className="inline-flex items-center gap-1 text-xs">
              <LanguageBadge language="python" /> {stats.solvedAllTime.python}
            </span>
          </div>
        </Stat>
        <Stat icon={TrophyIcon} label="Patterns mastered" value={`${countMastered(mastery, "combined")} / ${mastery.length}`} />
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Pattern mastery</CardTitle>
        </CardHeader>
        <CardContent>
          <MasteryHeatmap mastery={mastery} ownerName={isSelf ? "You" : profile.displayName} viewerMastery={viewerMastery} />
        </CardContent>
      </Card>

      <Card data-testid="profile-sprints">
        <CardHeader>
          <CardTitle>Recognition sprints</CardTitle>
        </CardHeader>
        <CardContent>
          <SprintStatsSummary stats={sprintStats} />
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="min-w-0 space-y-3">
          <h2 className="text-lg font-semibold">Solved problems</h2>
          <SolvedProblems ownerId={profile.userId} ownerName={profile.displayName} problems={solved} canViewCode={shares} />
        </section>
        <section className="min-w-0 space-y-3">
          <h2 className="text-lg font-semibold">Recent activity</h2>
          <FeedList initialItems={feed.items} nextCursor={feed.nextCursor} userIds={[profile.userId]} viewerId={user.id} />
        </section>
      </div>
    </div>
  );
}
