/**
 * What happens right after Supabase has authenticated someone: decides membership and returns
 * where to send them. Shared by /auth/callback (GitHub, magic link) and the dev-only
 * /auth/password route, so tests exercise the real invite rules.
 *
 *   existing profile            → sync is_admin → `next` or /today | /onboarding
 *   admin email or valid invite → create profile + settings, redeem invite → /onboarding
 *   otherwise                   → sign out → /invite-only[?reason=…]
 */
import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { profiles } from "@/db/schema";
import { clearInviteCookie, getInviteCookie } from "./invite-cookie";
import { InviteUnavailableError, validateInvite } from "./invites";
import { createMemberProfile } from "./membership";
import { safeNextPath } from "./redirect";
import { isAdminEmail, type SessionUser } from "./state";

type AuthClient = { auth: { signOut: () => Promise<unknown> } };

export async function completeSignIn(
  supabase: AuthClient,
  sessionUser: SessionUser,
  next?: string | null,
): Promise<string> {
  const isAdmin = isAdminEmail(sessionUser.email);
  const inviteToken = await getInviteCookie();

  // 1. Existing member.
  const [existing] = await db
    .select({ onboarded: profiles.onboarded, isAdmin: profiles.isAdmin })
    .from(profiles)
    .where(eq(profiles.userId, sessionUser.id))
    .limit(1);
  if (existing) {
    if (existing.isAdmin !== isAdmin) {
      await db.update(profiles).set({ isAdmin }).where(eq(profiles.userId, sessionUser.id));
    }
    if (inviteToken) await clearInviteCookie();
    return existing.onboarded ? safeNextPath(next ?? null) : "/onboarding";
  }

  // 2. New member: admin email or a valid invite (with email-lock check).
  const inviteCheck = inviteToken ? await validateInvite(inviteToken, sessionUser.email) : null;
  if (isAdmin || inviteCheck?.ok) {
    try {
      await createMemberProfile({
        sessionUser,
        isAdmin,
        // Admins don't consume an invite.
        invite: !isAdmin && inviteCheck?.ok ? inviteCheck.invite : null,
      });
    } catch (err) {
      if (!(err instanceof InviteUnavailableError)) throw err;
      await supabase.auth.signOut();
      await clearInviteCookie();
      return "/invite-only?reason=used";
    }
    if (inviteToken) await clearInviteCookie();
    return "/onboarding";
  }

  // 3. Not allowed in.
  await supabase.auth.signOut();
  if (inviteToken) await clearInviteCookie();
  return inviteCheck && !inviteCheck.ok ? `/invite-only?reason=${inviteCheck.reason}` : "/invite-only";
}
