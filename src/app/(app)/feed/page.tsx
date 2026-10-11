// OWNED BY: Social session — placeholder from Stage 0
import type { Metadata } from "next";
import { RssIcon } from "lucide-react";

import { EmptyState, PageHeader } from "@/components/shared";

export const metadata: Metadata = { title: "Feed" };

export default function FeedPage() {
  return (
    <>
      <PageHeader title="Feed" />
      <EmptyState
        icon={RssIcon}
        title="Coming soon — built in a later stage"
        description="What your friends have been up to — solved problems, streaks and milestones."
      />
    </>
  );
}
