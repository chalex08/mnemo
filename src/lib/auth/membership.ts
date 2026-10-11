import "server-only";
import { randomBytes } from "node:crypto";
import { and, asc, eq, ne, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { profiles, userSettings } from "@/db/schema";
import type { Invite, Profile } from "@/types";
import { redeemInvite, type ProfileSummary } from "./invites";
import type { SessionUser } from "./state";

function metaString(metadata: Record<string, unknown>, key: string): string | null {
  const v = metadata[key];
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

/** Best-effort display name from OAuth metadata, else the email's local part. */
export function displayNameFromSession(user: SessionUser): string {
  const name =
    metaString(user.metadata, "full_name") ??
    metaString(user.metadata, "name") ??
    metaString(user.metadata, "user_name") ??
    user.email?.split("@")[0] ??
    "New member";
  return name.slice(0, 50);
}

/** Provider avatar (GitHub sets `avatar_url`), or null. */
export function avatarFromSession(user: SessionUser): string | null {
  const url = metaString(user.metadata, "avatar_url");
  return url && /^https?:\/\//i.test(url) ? url : null;
}

/**
 * Creates the member's profile (temporary `user_xxxxxxxx` username,
 * onboarded=false) and default settings, and redeems `invite` — all in one
 * transaction. Returns false if a profile already existed (concurrent
 * callback). Throws InviteUnavailableError if the invite was taken meanwhile.
 */
export async function createMemberProfile(args: {
  sessionUser: SessionUser;
  isAdmin: boolean;
  invite: Invite | null;
}): Promise<boolean> {
  const { sessionUser, isAdmin, invite } = args;
  return db.transaction(async (tx) => {
    const created = await tx
      .insert(profiles)
      .values({
        userId: sessionUser.id,
        username: `user_${randomBytes(4).toString("hex")}`,
        displayName: displayNameFromSession(sessionUser),
        avatarUrl: avatarFromSession(sessionUser),
        isAdmin,
        invitedBy: invite?.createdBy ?? null,
        onboarded: false,
      })
      .onConflictDoNothing({ target: profiles.userId })
      .returning({ userId: profiles.userId });
    if (created.length === 0) return false;

    await tx.insert(userSettings).values({ userId: sessionUser.id }).onConflictDoNothing();
    if (invite) await redeemInvite(tx, invite.id, sessionUser.id);
    return true;
  });
}

/** True if another profile already uses `username`. */
export async function isUsernameTaken(username: string, exceptUserId?: string): Promise<boolean> {
  const rows = await db
    .select({ userId: profiles.userId })
    .from(profiles)
    .where(
      exceptUserId
        ? and(eq(profiles.username, username), ne(profiles.userId, exceptUserId))
        : eq(profiles.username, username),
    )
    .limit(1);
  return rows.length > 0;
}

/** Public summary of one profile, or null. */
export async function getProfileSummary(userId: string | null): Promise<ProfileSummary | null> {
  if (!userId) return null;
  const [row] = await db
    .select({
      userId: profiles.userId,
      username: profiles.username,
      displayName: profiles.displayName,
      avatarUrl: profiles.avatarUrl,
    })
    .from(profiles)
    .where(eq(profiles.userId, userId))
    .limit(1);
  return row ?? null;
}

export type MemberRow = Profile & { inviter: ProfileSummary | null };

/** All members (oldest first) with who invited them. Admin only. */
export async function listMembers(): Promise<MemberRow[]> {
  const inviter = alias(profiles, "inviter");
  const rows = await db
    .select({
      profile: profiles,
      inviter: {
        userId: inviter.userId,
        username: inviter.username,
        displayName: inviter.displayName,
        avatarUrl: inviter.avatarUrl,
      },
    })
    .from(profiles)
    .leftJoin(inviter, eq(profiles.invitedBy, inviter.userId))
    .orderBy(asc(profiles.createdAt));
  return rows.map((r) => ({ ...r.profile, inviter: r.inviter?.userId ? r.inviter : null }));
}

/** Member count (for the admin overview). */
export async function countMembers(): Promise<number> {
  const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(profiles);
  return row?.n ?? 0;
}

/**
 * Deletes a member's profile; every per-user table cascades from it.
 * The Supabase auth user remains, but without a profile they are signed out
 * on their next request and need a new invite to get back in.
 */
export async function removeMember(userId: string): Promise<boolean> {
  const rows = await db
    .delete(profiles)
    .where(eq(profiles.userId, userId))
    .returning({ userId: profiles.userId });
  return rows.length > 0;
}
