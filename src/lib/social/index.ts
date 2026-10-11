/**
 * Friendship helpers used for permission checks. Server-only.
 * Friendship is symmetric: one `friendships` row per unordered pair, "accepted" = friends.
 *
 * @example
 *   if (!(await canViewUserData(viewer.id, profile.userId))) notFound();
 */
import "server-only";
import { and, eq, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { friendships } from "@/db/schema";

/** True if users `a` and `b` have an accepted friendship (false for a === b). */
export async function areFriends(a: string, b: string): Promise<boolean> {
  if (a === b) return false;
  const rows = await db
    .select({ id: friendships.id })
    .from(friendships)
    .where(
      and(
        eq(friendships.status, "accepted"),
        or(
          and(eq(friendships.requesterId, a), eq(friendships.addresseeId, b)),
          and(eq(friendships.requesterId, b), eq(friendships.addresseeId, a)),
        ),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

/** User ids of everyone with an accepted friendship with `userId` (excludes the user). */
export async function getFriendIds(userId: string): Promise<string[]> {
  const rows = await db
    .select({
      friendId: sql<string>`case when ${friendships.requesterId} = ${userId} then ${friendships.addresseeId} else ${friendships.requesterId} end`,
    })
    .from(friendships)
    .where(
      and(
        eq(friendships.status, "accepted"),
        or(eq(friendships.requesterId, userId), eq(friendships.addresseeId, userId)),
      ),
    );
  return rows.map((r) => r.friendId);
}

/**
 * Whether `viewerId` may see `ownerId`'s practice data (attempts, stats, feed events…):
 * true for the same user or accepted friends.
 */
export async function canViewUserData(viewerId: string, ownerId: string): Promise<boolean> {
  if (viewerId === ownerId) return true;
  return areFriends(viewerId, ownerId);
}
