/**
 * Serialisable feed shapes shared by the server query layer, server actions and client components.
 * Type-only imports + one constant: safe to import from client code.
 */
import type { ActivityPayloads, FeedAuthor } from "@/lib/activity";
import type { ActivityType, ReactionEmoji } from "@/types";

/** Same set and order as REACTION_EMOJIS (asserted in queries.test.ts); duplicated so clients avoid the schema module. */
export const FEED_REACTIONS = ["🔥", "👏", "🧠", "💪", "😂"] as const satisfies readonly ReactionEmoji[];

/** A user referenced by an event or reaction (reactor, challenge partner, inviter). */
export type FeedUserRef = { userId: string; username: string; displayName: string };

/** One feed event, JSON-safe (createdAt is an ISO string). Payload is typed by `type`, but may be malformed in old rows. */
export type FeedEntry = {
  [T in ActivityType]: {
    id: string;
    userId: string;
    type: T;
    payload: ActivityPayloads[T];
    /** ISO timestamp. */
    createdAt: string;
    author: FeedAuthor;
    /** Count per emoji (every emoji present, 0 if none). */
    reactions: Record<ReactionEmoji, number>;
    /** Emojis the viewer has reacted with. */
    viewerReactions: ReactionEmoji[];
    /** Who reacted, per emoji, oldest first. Missing key = nobody. */
    reactors: Partial<Record<ReactionEmoji, FeedUserRef[]>>;
    /** Users referenced by the payload (toUserId / fromUserId / invitedBy), keyed by user id. */
    refs: Record<string, FeedUserRef>;
  };
}[ActivityType];

export type FeedPage = {
  items: FeedEntry[];
  /** Pass to loadMoreFeed as `before`; null when there are no more items. */
  nextCursor: string | null;
};

export type ToggleReactionResult = {
  emoji: ReactionEmoji;
  reacted: boolean;
  count: number;
  /** Fresh list of who reacted with this emoji. */
  reactors: FeedUserRef[];
};
