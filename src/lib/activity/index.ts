/**
 * Activity feed: typed events written by features, read by the feed/profile pages. Server-only.
 *
 * @example
 *   await recordActivity(user.id, "problem_solved", {
 *     attemptId, problemId, slug, title, language: "cpp", outcome: "solved_clean", durationSeconds: 900,
 *   });
 *   const feed = await getActivityFeed(user.id, { limit: 30 });
 */
import "server-only";
import { and, desc, eq, inArray, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { activityEvents, activityReactions, profiles, REACTION_EMOJIS } from "@/db/schema";
import { canViewUserData, getFriendIds } from "@/lib/social";
import type { ActivityType, AttemptOutcome, DrillRating, Language, Profile, ReactionEmoji } from "@/types";

export { REACTION_EMOJIS };

/** Payload shape stored in activity_events.payload for each activity type. */
export type ActivityPayloads = {
  problem_solved: {
    attemptId: string;
    problemId: string;
    slug: string;
    title: string;
    language: Language;
    outcome: AttemptOutcome;
    durationSeconds: number;
  };
  /** A re-attempt of a previously solved problem (e.g. from review). */
  problem_redo: {
    attemptId: string;
    problemId: string;
    slug: string;
    title: string;
    language: Language;
    outcome: AttemptOutcome;
    durationSeconds: number;
  };
  template_mastered: { patternId: string; slug: string; name: string; language: Language };
  drill_completed: {
    drillId: string;
    patternId: string;
    slug: string;
    name: string;
    language: Language;
    rating: DrillRating;
    durationSeconds: number;
  };
  mock_completed: {
    mockSessionId: string;
    language: Language;
    problemCount: number;
    solvedCount: number;
    durationMinutes: number;
  };
  /**
   * Recognition sprints are language-neutral (`language: null`); `problemsSolved` is the number
   * correct out of `total`.
   */
  sprint_completed: {
    name: string;
    problemsSolved: number;
    minutes: number;
    language: Language | null;
    kind?: "recognition";
    total?: number;
    avgResponseMs?: number;
    firstAttemptId?: string;
  };
  streak_milestone: { days: number };
  pattern_mastered: { patternId: string; slug: string; name: string };
  challenge_sent: {
    challengeId: string;
    toUserId: string;
    problemId: string;
    slug: string;
    title: string;
    /** null = either language. */
    language: Language | null;
  };
  challenge_completed: {
    challengeId: string;
    fromUserId: string;
    problemId: string;
    slug: string;
    title: string;
    language: Language;
    outcome: AttemptOutcome;
    attemptId: string;
  };
  joined: { invitedBy: string | null };
};

/** An activity event with its payload typed by `type` (discriminated union). */
export type TypedActivityEvent = {
  [T in ActivityType]: {
    id: string;
    userId: string;
    type: T;
    payload: ActivityPayloads[T];
    createdAt: Date;
  };
}[ActivityType];

export type FeedAuthor = Pick<Profile, "userId" | "username" | "displayName" | "avatarUrl">;

export type FeedItem = TypedActivityEvent & {
  author: FeedAuthor;
  /** Count per emoji (every emoji present, 0 if none). */
  reactions: Record<ReactionEmoji, number>;
  /** Emojis the viewer has reacted with. */
  viewerReactions: ReactionEmoji[];
};

/**
 * Appends an activity event for `userId`. Call after the underlying action succeeded.
 * Pass `createdAt` only for seeds/backfills.
 */
export async function recordActivity<T extends ActivityType>(
  userId: string,
  type: T,
  payload: ActivityPayloads[T],
  opts: { createdAt?: Date } = {},
): Promise<TypedActivityEvent> {
  const [row] = await db
    .insert(activityEvents)
    .values({
      userId,
      type,
      payload: payload as Record<string, unknown>,
      ...(opts.createdAt ? { createdAt: opts.createdAt } : {}),
    })
    .returning();
  return row as TypedActivityEvent;
}

/**
 * Like recordActivity, for events that may be posted only once: `streak_milestone` (per days
 * value), `template_mastered` (per pattern and language) and `pattern_mastered` (per pattern).
 * A unique index enforces this, so concurrent calls can't double-post. Returns null if the event
 * already existed.
 */
export async function recordActivityOnce<T extends "streak_milestone" | "template_mastered" | "pattern_mastered">(
  userId: string,
  type: T,
  payload: ActivityPayloads[T],
): Promise<TypedActivityEvent | null> {
  const [row] = await db
    .insert(activityEvents)
    .values({ userId, type, payload: payload as Record<string, unknown> })
    .onConflictDoNothing()
    .returning();
  return (row as TypedActivityEvent | undefined) ?? null;
}

function emptyReactionCounts(): Record<ReactionEmoji, number> {
  return Object.fromEntries(REACTION_EMOJIS.map((e) => [e, 0])) as Record<ReactionEmoji, number>;
}

/**
 * Feed for `viewerId`: events by the viewer and their accepted friends, newest first,
 * with author profile and reaction counts. Paginate with `before` = last item's createdAt.
 * `userIds` narrows to specific authors (e.g. a profile page); ids the viewer can't see are dropped.
 */
export async function getActivityFeed(
  viewerId: string,
  opts: { limit?: number; before?: Date; userIds?: string[] } = {},
): Promise<FeedItem[]> {
  const limit = Math.max(1, Math.min(opts.limit ?? 30, 100));
  const visible = new Set([viewerId, ...(await getFriendIds(viewerId))]);
  const authorIds = opts.userIds ? opts.userIds.filter((id) => visible.has(id)) : [...visible];
  if (authorIds.length === 0) return [];

  const rows = await db
    .select({
      event: activityEvents,
      author: {
        userId: profiles.userId,
        username: profiles.username,
        displayName: profiles.displayName,
        avatarUrl: profiles.avatarUrl,
      },
    })
    .from(activityEvents)
    .innerJoin(profiles, eq(profiles.userId, activityEvents.userId))
    .where(
      and(
        inArray(activityEvents.userId, authorIds),
        opts.before ? lt(activityEvents.createdAt, opts.before) : undefined,
      ),
    )
    .orderBy(desc(activityEvents.createdAt), desc(activityEvents.id))
    .limit(limit);
  if (rows.length === 0) return [];

  const reactionRows = await db
    .select({
      eventId: activityReactions.eventId,
      emoji: activityReactions.emoji,
      count: sql<number>`count(*)::int`,
      mine: sql<boolean>`bool_or(${activityReactions.userId} = ${viewerId})`,
    })
    .from(activityReactions)
    .where(inArray(activityReactions.eventId, rows.map((r) => r.event.id)))
    .groupBy(activityReactions.eventId, activityReactions.emoji);

  const byEvent = new Map<string, { counts: Record<ReactionEmoji, number>; mine: ReactionEmoji[] }>();
  for (const r of reactionRows) {
    let entry = byEvent.get(r.eventId);
    if (!entry) {
      entry = { counts: emptyReactionCounts(), mine: [] };
      byEvent.set(r.eventId, entry);
    }
    entry.counts[r.emoji] = r.count;
    if (r.mine) entry.mine.push(r.emoji);
  }

  return rows.map(({ event, author }) => {
    const reactions = byEvent.get(event.id);
    return {
      ...(event as TypedActivityEvent),
      author,
      reactions: reactions?.counts ?? emptyReactionCounts(),
      viewerReactions: reactions?.mine ?? [],
    };
  });
}

/**
 * Adds the viewer's `emoji` reaction to an event, or removes it if already present.
 * Throws "Activity event not found" if the event doesn't exist or the user can't view it.
 * Returns whether the reaction is now present and the new count for that emoji.
 */
export async function toggleReaction(
  userId: string,
  eventId: string,
  emoji: ReactionEmoji,
): Promise<{ reacted: boolean; count: number }> {
  if (!(REACTION_EMOJIS as readonly string[]).includes(emoji)) {
    throw new Error(`Invalid reaction emoji "${String(emoji)}"`);
  }
  const [event] = await db
    .select({ userId: activityEvents.userId })
    .from(activityEvents)
    .where(eq(activityEvents.id, eventId))
    .limit(1);
  if (!event || !(await canViewUserData(userId, event.userId))) {
    throw new Error("Activity event not found");
  }

  const match = and(
    eq(activityReactions.eventId, eventId),
    eq(activityReactions.userId, userId),
    eq(activityReactions.emoji, emoji),
  );
  const removed = await db.delete(activityReactions).where(match).returning({ id: activityReactions.id });
  let reacted = false;
  if (removed.length === 0) {
    await db.insert(activityReactions).values({ eventId, userId, emoji }).onConflictDoNothing();
    reacted = true;
  }
  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(activityReactions)
    .where(and(eq(activityReactions.eventId, eventId), eq(activityReactions.emoji, emoji)));
  return { reacted, count };
}
