/**
 * Friendship logic for the social layer. Server-only.
 *
 * One `friendships` row per unordered pair. Status transitions:
 *   (none) --send--> pending --accept--> accepted --unfriend--> (row deleted)
 *                    pending --decline-> declined (row kept; either side may send a fresh request)
 *                    pending --cancel--> (row deleted, requester only)
 *
 * Functions here take the acting user's id explicitly; the server actions in ./actions.ts
 * pass `getCurrentUser().id`, never an id from the client.
 */
import "server-only";
import { and, asc, eq, ilike, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { friendships, profiles } from "@/db/schema";
import type { Friendship } from "@/types";

export type FriendStatus =
  | { kind: "self" }
  | { kind: "none" }
  /** I sent a pending request. */
  | { kind: "outgoing"; friendshipId: string }
  /** They sent me a pending request. */
  | { kind: "incoming"; friendshipId: string }
  | { kind: "friends"; friendshipId: string };

export type MemberSummary = {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
};

const memberColumns = {
  userId: profiles.userId,
  username: profiles.username,
  displayName: profiles.displayName,
  avatarUrl: profiles.avatarUrl,
};

function pairWhere(a: string, b: string) {
  return or(
    and(eq(friendships.requesterId, a), eq(friendships.addresseeId, b)),
    and(eq(friendships.requesterId, b), eq(friendships.addresseeId, a)),
  );
}

async function getPair(a: string, b: string): Promise<Friendship | null> {
  const [row] = await db.select().from(friendships).where(pairWhere(a, b)).limit(1);
  return row ?? null;
}

/** Maps a friendship row (or none) to the status as seen by `viewerId`. Pure. */
export function statusFromRow(viewerId: string, otherId: string, row: Friendship | null): FriendStatus {
  if (viewerId === otherId) return { kind: "self" };
  if (!row || row.status === "declined") return { kind: "none" };
  if (row.status === "accepted") return { kind: "friends", friendshipId: row.id };
  return row.requesterId === viewerId
    ? { kind: "outgoing", friendshipId: row.id }
    : { kind: "incoming", friendshipId: row.id };
}

export async function getFriendStatus(viewerId: string, otherId: string): Promise<FriendStatus> {
  if (viewerId === otherId) return { kind: "self" };
  return statusFromRow(viewerId, otherId, await getPair(viewerId, otherId));
}

/** Status of the viewer with every other member, keyed by the other user's id (missing = none). */
export async function getFriendStatusMap(viewerId: string): Promise<Map<string, FriendStatus>> {
  const rows = await db
    .select()
    .from(friendships)
    .where(or(eq(friendships.requesterId, viewerId), eq(friendships.addresseeId, viewerId)));
  const map = new Map<string, FriendStatus>();
  for (const row of rows) {
    const other = row.requesterId === viewerId ? row.addresseeId : row.requesterId;
    map.set(other, statusFromRow(viewerId, other, row));
  }
  return map;
}

async function assertMember(userId: string) {
  const [row] = await db
    .select({ userId: profiles.userId })
    .from(profiles)
    .where(and(eq(profiles.userId, userId), eq(profiles.onboarded, true)))
    .limit(1);
  if (!row) throw new Error("Member not found");
}

/**
 * Sends a friend request from `userId` to `targetId`. If the target already sent one to us,
 * it's accepted instead. Re-sending after a decline (by either side) starts a new pending request.
 */
export async function sendFriendRequestFor(userId: string, targetId: string): Promise<FriendStatus> {
  if (userId === targetId) throw new Error("You can't friend yourself");
  await assertMember(targetId);
  const existing = await getPair(userId, targetId);
  if (!existing) {
    const [row] = await db
      .insert(friendships)
      .values({ requesterId: userId, addresseeId: targetId, status: "pending" })
      .onConflictDoNothing()
      .returning();
    // Lost a race with the other side's request: fall through to the current state.
    if (!row) return getFriendStatus(userId, targetId);
    return statusFromRow(userId, targetId, row);
  }
  if (existing.status === "accepted") return statusFromRow(userId, targetId, existing);
  if (existing.status === "pending") {
    if (existing.requesterId === userId) return statusFromRow(userId, targetId, existing);
    return respondToRequestFor(userId, existing.id, true);
  }
  // declined -> fresh request from the sender
  const [row] = await db
    .update(friendships)
    .set({ requesterId: userId, addresseeId: targetId, status: "pending", createdAt: new Date(), respondedAt: null })
    .where(eq(friendships.id, existing.id))
    .returning();
  return statusFromRow(userId, targetId, row);
}

/** Accepts or declines a pending request addressed to `userId`. */
export async function respondToRequestFor(userId: string, friendshipId: string, accept: boolean): Promise<FriendStatus> {
  const [row] = await db
    .update(friendships)
    .set({ status: accept ? "accepted" : "declined", respondedAt: new Date() })
    .where(and(eq(friendships.id, friendshipId), eq(friendships.addresseeId, userId), eq(friendships.status, "pending")))
    .returning();
  if (!row) throw new Error("Friend request not found");
  return statusFromRow(userId, row.requesterId, row);
}

/** Withdraws a pending request that `userId` sent. */
export async function cancelRequestFor(userId: string, friendshipId: string): Promise<void> {
  const removed = await db
    .delete(friendships)
    .where(and(eq(friendships.id, friendshipId), eq(friendships.requesterId, userId), eq(friendships.status, "pending")))
    .returning({ id: friendships.id });
  if (removed.length === 0) throw new Error("Friend request not found");
}

/** Removes an accepted friendship between `userId` and `otherId`. No-op if they aren't friends. */
export async function unfriendFor(userId: string, otherId: string): Promise<void> {
  await db.delete(friendships).where(and(pairWhere(userId, otherId), eq(friendships.status, "accepted")));
}

/**
 * Makes a newly joined member friends with whoever invited them (accepted immediately).
 * Idempotent; does nothing without an inviter or if the inviter's profile is gone.
 *
 * HOOK POINT (see docs/CHANGE_REQUESTS.md CR for auto-friend): call from the onboarding action
 * right after the `joined` activity is recorded.
 */
export async function autoFriendInviter(userId: string): Promise<boolean> {
  const [me] = await db
    .select({ invitedBy: profiles.invitedBy })
    .from(profiles)
    .where(eq(profiles.userId, userId))
    .limit(1);
  const inviterId = me?.invitedBy;
  if (!inviterId || inviterId === userId) return false;
  const [inviter] = await db.select({ userId: profiles.userId }).from(profiles).where(eq(profiles.userId, inviterId)).limit(1);
  if (!inviter) return false;

  const now = new Date();
  const existing = await getPair(userId, inviterId);
  if (existing) {
    if (existing.status === "accepted") return true;
    await db.update(friendships).set({ status: "accepted", respondedAt: now }).where(eq(friendships.id, existing.id));
    return true;
  }
  await db
    .insert(friendships)
    .values({ requesterId: inviterId, addresseeId: userId, status: "accepted", respondedAt: now })
    .onConflictDoNothing();
  return true;
}

export type FriendshipListItem = MemberSummary & { friendshipId: string; since: Date };

/** Accepted friends, incoming and outgoing pending requests for `userId`, each sorted by name. */
export async function listFriendships(userId: string): Promise<{
  friends: FriendshipListItem[];
  incoming: FriendshipListItem[];
  outgoing: FriendshipListItem[];
}> {
  const otherId = sql`case when ${friendships.requesterId} = ${userId} then ${friendships.addresseeId} else ${friendships.requesterId} end`;
  const rows = await db
    .select({
      ...memberColumns,
      friendshipId: friendships.id,
      status: friendships.status,
      requesterId: friendships.requesterId,
      createdAt: friendships.createdAt,
      respondedAt: friendships.respondedAt,
    })
    .from(friendships)
    .innerJoin(profiles, eq(profiles.userId, otherId))
    .where(
      and(
        or(eq(friendships.requesterId, userId), eq(friendships.addresseeId, userId)),
        ne(friendships.status, "declined"),
      ),
    )
    .orderBy(asc(profiles.displayName));

  const result = { friends: [] as FriendshipListItem[], incoming: [] as FriendshipListItem[], outgoing: [] as FriendshipListItem[] };
  for (const r of rows) {
    const item: FriendshipListItem = {
      userId: r.userId,
      username: r.username,
      displayName: r.displayName,
      avatarUrl: r.avatarUrl,
      friendshipId: r.friendshipId,
      since: r.status === "accepted" ? (r.respondedAt ?? r.createdAt) : r.createdAt,
    };
    if (r.status === "accepted") result.friends.push(item);
    else if (r.requesterId === userId) result.outgoing.push(item);
    else result.incoming.push(item);
  }
  return result;
}

/** Onboarded members other than `userId`, optionally filtered by username/display name. */
export async function listMembers(userId: string, search?: string, limit = 50): Promise<MemberSummary[]> {
  const q = search?.trim();
  const pattern = q ? `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
  return db
    .select(memberColumns)
    .from(profiles)
    .where(
      and(
        eq(profiles.onboarded, true),
        ne(profiles.userId, userId),
        pattern ? or(ilike(profiles.username, pattern), ilike(profiles.displayName, pattern)) : undefined,
      ),
    )
    .orderBy(asc(profiles.displayName))
    .limit(Math.max(1, Math.min(limit, 200)));
}

/** Accepted friends of `userId` as member summaries, sorted by name. */
export async function listFriends(userId: string): Promise<MemberSummary[]> {
  return (await listFriendships(userId)).friends.map(({ userId, username, displayName, avatarUrl }) => ({
    userId,
    username,
    displayName,
    avatarUrl,
  }));
}
