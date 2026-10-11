"use client";

import { useState, useTransition } from "react";
import { Loader2Icon, RssIcon } from "lucide-react";
import { toast } from "sonner";

import { EmptyState } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { loadMoreFeed } from "../../actions/feed";
import type { FeedEntry } from "../../feed/types";
import { FeedEventCard } from "./feed-event-card";

export type FeedListProps = {
  /** First page, from getFeedPage(viewerId, …).items. */
  initialItems: FeedEntry[];
  /** From getFeedPage(…).nextCursor; null hides "Load more". */
  nextCursor: string | null;
  /** Narrow to these authors (e.g. `[ownerId]` on a profile). Must match what produced initialItems. */
  userIds?: string[];
  /** Current user's id (for optimistic who-reacted updates). */
  viewerId?: string;
  emptyTitle?: React.ReactNode;
  emptyDescription?: React.ReactNode;
  className?: string;
};

/** Cards for feed events with cursor-based "Load more". */
export function FeedList({
  initialItems,
  nextCursor: initialCursor,
  userIds,
  viewerId,
  emptyTitle = "Nothing here yet",
  emptyDescription = "Solve a problem or add some friends — their activity will show up here.",
  className,
}: FeedListProps) {
  const [items, setItems] = useState(initialItems);
  const [cursor, setCursor] = useState(initialCursor);
  const [loading, startTransition] = useTransition();

  if (items.length === 0) {
    return <EmptyState icon={RssIcon} title={emptyTitle} description={emptyDescription} className={className} />;
  }

  const loadMore = () => {
    if (!cursor) return;
    startTransition(async () => {
      try {
        const page = await loadMoreFeed(cursor, userIds);
        setItems((prev) => {
          const seen = new Set(prev.map((i) => i.id));
          return [...prev, ...page.items.filter((i) => !seen.has(i.id))];
        });
        setCursor(page.nextCursor);
      } catch {
        toast.error("Couldn't load more activity. Please try again.");
      }
    });
  };

  return (
    <div className={cn("space-y-3", className)}>
      <ul className="space-y-3" aria-label="Activity">
        {items.map((item) => (
          <li key={item.id}>
            <FeedEventCard item={item} viewerId={viewerId} />
          </li>
        ))}
      </ul>
      {cursor ? (
        <div className="flex justify-center pt-1">
          <Button variant="outline" onClick={loadMore} disabled={loading} className="w-full sm:w-auto">
            {loading ? <Loader2Icon className="animate-spin" aria-hidden /> : null}
            {loading ? "Loading…" : "Load more"}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
