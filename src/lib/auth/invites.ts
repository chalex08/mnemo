import "server-only";
import { randomBytes } from "node:crypto";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db, type DB } from "@/db";
import { invites, profiles } from "@/db/schema";
import type { Invite } from "@/types";
import { checkInvite, inviteStatus, normalizeEmail, type InviteCheckResult, type InviteStatus } from "./invite-rules";

export type { InviteCheckResult, InviteInvalidReason, InviteStatus } from "./invite-rules";

/** A database handle or an open transaction. */
export type DbOrTx = DB | Parameters<Parameters<DB["transaction"]>[0]>[0];

/** Minimal public profile info shown next to invites/members. */
export type ProfileSummary = {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
};

export type InviteWithPeople = Invite & {
  status: InviteStatus;
  creator: ProfileSummary | null;
  usedByProfile: ProfileSummary | null;
};

/** Thrown by redeemInvite when the invite was used/revoked/expired concurrently. */
export class InviteUnavailableError extends Error {
  constructor() {
    super("Invite is no longer available");
    this.name = "InviteUnavailableError";
  }
}

/** 24 random bytes as base64url (32 chars, URL-safe). */
export function generateInviteToken(): string {
  return randomBytes(24).toString("base64url");
}

/**
 * Looks up `token` and checks it is redeemable now. Pass `email` to also
 * enforce the invite's email lock (see checkInvite for the semantics).
 */
export async function validateInvite(token: string, email?: string | null): Promise<InviteCheckResult> {
  if (!token || token.length > 128) return { ok: false, reason: "not_found" };
  const [invite] = await db.select().from(invites).where(eq(invites.token, token)).limit(1);
  return checkInvite(invite, new Date(), email);
}

/** Creates an invite. Caller must have checked the creator is an admin. */
export async function createInvite(input: {
  createdBy: string;
  note?: string | null;
  email?: string | null;
  expiresInDays: number;
}): Promise<Invite> {
  const expiresAt = new Date(Date.now() + input.expiresInDays * 24 * 60 * 60 * 1000);
  const [invite] = await db
    .insert(invites)
    .values({
      token: generateInviteToken(),
      createdBy: input.createdBy,
      note: input.note?.trim() || null,
      email: input.email?.trim() ? normalizeEmail(input.email) : null,
      expiresAt,
    })
    .returning();
  return invite;
}

/** Revokes an unused invite. Returns false if it doesn't exist or was already used. */
export async function revokeInvite(inviteId: string): Promise<boolean> {
  const rows = await db
    .update(invites)
    .set({ revoked: true })
    .where(and(eq(invites.id, inviteId), isNull(invites.usedBy)))
    .returning({ id: invites.id });
  return rows.length > 0;
}

/** All invites, newest first, with creator and redeemer profiles. Admin only. */
export async function listInvites(): Promise<InviteWithPeople[]> {
  const creator = alias(profiles, "creator");
  const redeemer = alias(profiles, "redeemer");
  const rows = await db
    .select({
      invite: invites,
      creator: {
        userId: creator.userId,
        username: creator.username,
        displayName: creator.displayName,
        avatarUrl: creator.avatarUrl,
      },
      usedByProfile: {
        userId: redeemer.userId,
        username: redeemer.username,
        displayName: redeemer.displayName,
        avatarUrl: redeemer.avatarUrl,
      },
    })
    .from(invites)
    .leftJoin(creator, eq(invites.createdBy, creator.userId))
    .leftJoin(redeemer, eq(invites.usedBy, redeemer.userId))
    .orderBy(desc(invites.createdAt));

  const now = new Date();
  return rows.map((r) => ({
    ...r.invite,
    status: inviteStatus(r.invite, now),
    creator: r.creator?.userId ? r.creator : null,
    usedByProfile: r.usedByProfile?.userId ? r.usedByProfile : null,
  }));
}

/**
 * Marks the invite as used by `userId`. Call inside the transaction that
 * creates the profile. The `used_by is null` guard makes it single-use even
 * under concurrent redemptions; throws InviteUnavailableError if it lost.
 */
export async function redeemInvite(tx: DbOrTx, inviteId: string, userId: string): Promise<void> {
  const rows = await tx
    .update(invites)
    .set({ usedBy: userId, usedAt: new Date() })
    .where(
      and(
        eq(invites.id, inviteId),
        isNull(invites.usedBy),
        eq(invites.revoked, false),
        gt(invites.expiresAt, new Date()),
      ),
    )
    .returning({ id: invites.id });
  if (rows.length === 0) throw new InviteUnavailableError();
}
