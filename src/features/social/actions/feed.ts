"use server";

import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { REACTION_EMOJIS, toggleReaction } from "@/lib/activity";
import { DEFAULT_FEED_LIMIT, getFeedPage, getReactors } from "../feed/queries";
import type { FeedPage, ToggleReactionResult } from "../feed/types";

const loadMoreInput = z.object({
  before: z.iso.datetime({ offset: true }),
  userIds: z.array(z.uuid()).max(50).optional(),
});

const reactionInput = z.object({
  eventId: z.uuid(),
  emoji: z.enum(REACTION_EMOJIS),
});

/** Next page of the current user's feed, older than `before` (a nextCursor from a previous page). */
export async function loadMoreFeed(before: string, userIds?: string[]): Promise<FeedPage> {
  const user = await getCurrentUser();
  const input = loadMoreInput.parse({ before, userIds });
  return getFeedPage(user.id, {
    before: new Date(input.before),
    limit: DEFAULT_FEED_LIMIT,
    userIds: input.userIds,
  });
}

/** Toggles the current user's `emoji` reaction on an event they can see. */
export async function toggleFeedReaction(eventId: string, emoji: string): Promise<ToggleReactionResult> {
  const user = await getCurrentUser();
  const input = reactionInput.parse({ eventId, emoji });
  const { reacted, count } = await toggleReaction(user.id, input.eventId, input.emoji);
  const reactors = (await getReactors([input.eventId], input.emoji)).get(input.eventId)?.[input.emoji] ?? [];
  return { emoji: input.emoji, reacted, count, reactors };
}
