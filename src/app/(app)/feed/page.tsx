// OWNED BY: Social session
import type { Metadata } from "next";

import { PageHeader } from "@/components/shared";
import { FeedList } from "@/features/social/components/feed";
import { getFeedPage } from "@/features/social/feed/queries";
import { getCurrentUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Feed" };

export default async function FeedPage() {
  const user = await getCurrentUser();
  const { items, nextCursor } = await getFeedPage(user.id, { limit: 20 });

  return (
    <div className="mx-auto w-full max-w-2xl">
      <PageHeader title="Feed" description="What you and your friends have been up to." />
      <FeedList
        initialItems={items}
        nextCursor={nextCursor}
        viewerId={user.id}
        emptyTitle="Your feed is quiet"
        emptyDescription="Solve a problem, finish a drill or add friends — activity shows up here."
      />
    </div>
  );
}
