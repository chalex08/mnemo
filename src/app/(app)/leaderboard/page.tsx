// OWNED BY: Social session
import type { Metadata } from "next";
import Link from "next/link";
import { UserPlusIcon } from "lucide-react";

import { EmptyState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import {
  LeaderboardFilters,
  LeaderboardList,
  MetricTabs,
  leaderboardTitle,
} from "@/features/social/leaderboard/components";
import { parseLeaderboardParams } from "@/features/social/leaderboard/core";
import { getLeaderboard } from "@/features/social/leaderboard/queries";
import { getCurrentUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Leaderboard" };

export default async function LeaderboardPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const user = await getCurrentUser();
  const state = parseLeaderboardParams(await searchParams);
  const rows = await getLeaderboard(user.id, state);
  const hasFriends = rows.length > 1;

  return (
    <>
      <PageHeader title="Leaderboard" description="Friendly rankings between you and your friends." />
      <MetricTabs state={state} />
      <LeaderboardFilters state={state} />
      <LeaderboardList rows={rows} title={leaderboardTitle(state)} />
      {hasFriends ? null : (
        <EmptyState
          icon={UserPlusIcon}
          className="mt-6"
          title="It's lonely at the top"
          description="Add friends to see how you compare."
          action={
            <Button asChild variant="outline" size="sm">
              <Link href="/friends">Find friends</Link>
            </Button>
          }
        />
      )}
    </>
  );
}
