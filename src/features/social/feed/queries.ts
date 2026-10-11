/**
 * Feed data loader: getActivityFeed plus who-reacted and referenced users, all JSON-safe. Server-only.
 *
 *   const { items, nextCursor } = await getFeedPage(user.id, { limit: 20 });
 */
import "server-only";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { activityReactions, profiles } from "@/db/schema";
import { getActivityFeed, type FeedItem } from "@/lib/activity";
import type { ReactionEmoji } from "@/types";
import type { FeedEntry, FeedPage, FeedUserRef } from "./types";
import { limitDb } from "../db-limit";

export const DEFAULT_FEED_LIMIT = 20;

/** Payload keys that hold another user's id, per event type. */
function referencedUserIds(item: FeedItem): string[] {
  const p = (item.payload ?? {}) as Record<string, unknown>;
  const keys =
    item.type === "challenge_sent" ? ["toUserId"]
    : item.type === "challenge_completed" ? ["fromUserId"]
    : item.type === "joined" ? ["invitedBy"]
    : [];
  return keys.map((k) => p[k]).filter((v): v is string => typeof v === "string" && UUID.test(v));
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Who reacted with each emoji on the given events (oldest reaction first). */
export async function getReactors(
  eventIds: string[],
  emoji?: ReactionEmoji,
): Promise<Map<string, Partial<Record<ReactionEmoji, FeedUserRef[]>>>> {
  const out = new Map<string, Partial<Record<ReactionEmoji, FeedUserRef[]>>>();
  if (eventIds.length === 0) return out;
  const rows = await db
    .select({
      eventId: activityReactions.eventId,
      emoji: activityReactions.emoji,
      userId: profiles.userId,
      username: profiles.username,
      displayName: profiles.displayName,
    })
    .from(activityReactions)
    .innerJoin(profiles, eq(profiles.userId, activityReactions.userId))
    .where(
      and(
        inArray(activityReactions.eventId, eventIds),
        emoji ? eq(activityReactions.emoji, emoji) : undefined,
      ),
    )
    .orderBy(asc(activityReactions.createdAt), asc(activityReactions.id));
  for (const r of rows) {
    let byEmoji = out.get(r.eventId);
    if (!byEmoji) {
      byEmoji = {};
      out.set(r.eventId, byEmoji);
    }
    (byEmoji[r.emoji] ??= []).push({ userId: r.userId, username: r.username, displayName: r.displayName });
  }
  return out;
}

/**
 * One page of the viewer's feed (self + accepted friends, newest first), narrowed to `userIds` if given.
 * `nextCursor` is the last item's createdAt (ISO) when the page is full, else null.
 */
export async function getFeedPage(
  viewerId: string,
  opts: { before?: Date; limit?: number; userIds?: string[] } = {},
): Promise<FeedPage> {
  const limit = Math.max(1, Math.min(opts.limit ?? DEFAULT_FEED_LIMIT, 100));
  const items = await getActivityFeed(viewerId, { limit, before: opts.before, userIds: opts.userIds });
  if (items.length === 0) return { items: [], nextCursor: null };

  const refIds = [...new Set(items.flatMap(referencedUserIds))];
  const [reactors, refRows] = await Promise.all([
    limitDb(() => getReactors(items.map((i) => i.id))),
    refIds.length
      ? limitDb(() =>
          db
            .select({ userId: profiles.userId, username: profiles.username, displayName: profiles.displayName })
            .from(profiles)
            .where(inArray(profiles.userId, refIds)),
        )
      : Promise.resolve([] as FeedUserRef[]),
  ]);
  const refsById = new Map(refRows.map((r) => [r.userId, r]));

  const entries = items.map((item): FeedEntry => {
    const refs: Record<string, FeedUserRef> = {};
    for (const id of referencedUserIds(item)) {
      const ref = refsById.get(id);
      if (ref) refs[id] = ref;
    }
    return {
      ...item,
      createdAt: item.createdAt.toISOString(),
      author: { ...item.author },
      reactions: { ...item.reactions },
      viewerReactions: [...item.viewerReactions],
      reactors: reactors.get(item.id) ?? {},
      refs,
    } as FeedEntry;
  });

  return {
    items: entries,
    nextCursor: items.length < limit ? null : items[items.length - 1]!.createdAt.toISOString(),
  };
}
