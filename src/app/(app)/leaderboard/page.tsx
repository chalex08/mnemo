// OWNED BY: Social session — placeholder from Stage 0
import type { Metadata } from "next";
import { TrophyIcon } from "lucide-react";

import { EmptyState, PageHeader } from "@/components/shared";

export const metadata: Metadata = { title: "Leaderboard" };

export default function LeaderboardPage() {
  return (
    <>
      <PageHeader title="Leaderboard" />
      <EmptyState
        icon={TrophyIcon}
        title="Coming soon — built in a later stage"
        description="Friendly weekly rankings across your group."
      />
    </>
  );
}
