/**
 * Feed UI. Server pages load data with getFeedPage() from "@/features/social/feed/queries" and render:
 *
 *   const { items, nextCursor } = await getFeedPage(user.id, { limit: 20, userIds: [ownerId] });
 *   <FeedList initialItems={items} nextCursor={nextCursor} userIds={[ownerId]} viewerId={user.id} />
 */
export { FeedList, type FeedListProps } from "./feed-list";
export { FeedEventCard, type FeedEventCardProps } from "./feed-event-card";
export { ReactionBar, type ReactionBarProps } from "./reaction-bar";
export type { FeedEntry, FeedPage, FeedUserRef } from "../../feed/types";
