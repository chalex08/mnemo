/**
 * Pure invite rules (no DB, no server-only) so they can be unit-tested and
 * reused by UI code. DB access lives in ./invites.ts.
 */
import type { Invite } from "@/types";

export type InviteInvalidReason =
  | "not_found"
  | "used"
  | "revoked"
  | "expired"
  | "email_mismatch";

export type InviteCheckResult =
  | { ok: true; invite: Invite }
  | { ok: false; reason: InviteInvalidReason };

export type InviteStatus = "active" | "used" | "revoked" | "expired";

/** Lower-cases and trims an email for comparison. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Decides whether `invite` can be redeemed at `now`.
 *
 * `email`:
 * - `undefined` → skip the email-lock check (e.g. on the /invite page, where
 *   we don't know who the visitor is yet);
 * - `string | null` → enforce the lock (null = the user has no email, which
 *   fails any locked invite).
 *
 * Check order: not_found → revoked → used → expired → email_mismatch.
 */
export function checkInvite(
  invite: Invite | null | undefined,
  now: Date,
  email?: string | null,
): InviteCheckResult {
  if (!invite) return { ok: false, reason: "not_found" };
  if (invite.revoked) return { ok: false, reason: "revoked" };
  if (invite.usedBy || invite.usedAt) return { ok: false, reason: "used" };
  if (invite.expiresAt.getTime() <= now.getTime()) return { ok: false, reason: "expired" };
  if (email !== undefined && invite.email) {
    if (!email || normalizeEmail(email) !== normalizeEmail(invite.email)) {
      return { ok: false, reason: "email_mismatch" };
    }
  }
  return { ok: true, invite };
}

/** Display status for admin lists. Revoked wins over used, used over expired. */
export function inviteStatus(
  invite: Pick<Invite, "revoked" | "usedBy" | "usedAt" | "expiresAt">,
  now: Date,
): InviteStatus {
  if (invite.revoked) return "revoked";
  if (invite.usedBy || invite.usedAt) return "used";
  if (invite.expiresAt.getTime() <= now.getTime()) return "expired";
  return "active";
}

/** "alice@example.com" → "a***@example.com". Used for the invite-page hint. */
export function maskEmail(email: string): string {
  const [local, domain] = email.trim().split("@");
  if (!domain) return "***";
  return `${local.slice(0, 1)}***@${domain}`;
}

/** Friendly copy for each invalid reason (used by /invite and /invite-only). */
export const INVITE_REASON_MESSAGES: Record<InviteInvalidReason, string> = {
  not_found: "We couldn't find this invite link. Double-check that you copied all of it.",
  used: "This invite has already been used. Each invite link works once.",
  revoked: "This invite was cancelled by whoever created it.",
  expired: "This invite has expired.",
  email_mismatch:
    "This invite is locked to a different email address. Sign in with the email it was sent to.",
};

/** Type guard for `?reason=` query params. */
export function isInviteInvalidReason(value: unknown): value is InviteInvalidReason {
  return typeof value === "string" && value in INVITE_REASON_MESSAGES;
}
