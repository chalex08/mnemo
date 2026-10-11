/**
 * OAuth / magic-link landing point. Exchanges the PKCE code for a session,
 * then decides membership:
 *   existing profile          → sync is_admin → /today (or `next`) | /onboarding
 *   admin email or valid invite → create profile + settings, redeem invite → /onboarding
 *   otherwise                 → sign out → /invite-only[?reason=…]
 */
import type { EmailOtpType } from "@supabase/supabase-js";
import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/db";
import { profiles } from "@/db/schema";
import { isAdminEmail } from "@/lib/auth";
import { clearInviteCookie, getInviteCookie } from "@/lib/auth/invite-cookie";
import { InviteUnavailableError, validateInvite } from "@/lib/auth/invites";
import { createMemberProfile } from "@/lib/auth/membership";
import { safeNextPath } from "@/lib/auth/redirect";
import type { SessionUser } from "@/lib/auth/state";
import { createClient } from "@/lib/supabase/server";

const EMAIL_OTP_TYPES = new Set(["email", "magiclink", "signup", "invite", "recovery", "email_change"]);

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const go = (path: string) => NextResponse.redirect(new URL(path, request.url));

  // Provider / Supabase errors come back as ?error=…&error_description=…
  const providerError = params.get("error_description") ?? params.get("error");
  if (providerError) {
    return go(`/login?error=${encodeURIComponent(providerError.slice(0, 200))}`);
  }

  const supabase = await createClient();
  const code = params.get("code");
  const tokenHash = params.get("token_hash");
  const otpType = params.get("type");

  let authUser: { id: string; email?: string; user_metadata?: Record<string, unknown> } | null = null;
  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return go("/login?error=link_invalid");
    authUser = data.user;
  } else if (tokenHash && otpType && EMAIL_OTP_TYPES.has(otpType)) {
    // Optional custom email template using {{ .TokenHash }} (works cross-device).
    const { data, error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: otpType as EmailOtpType,
    });
    if (error || !data.user) return go("/login?error=link_invalid");
    authUser = data.user;
  } else {
    return go("/login?error=missing_code");
  }
  if (!authUser) return go("/login?error=link_invalid");

  const sessionUser: SessionUser = {
    id: authUser.id,
    email: authUser.email ?? null,
    metadata: authUser.user_metadata ?? {},
  };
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
    return go(existing.onboarded ? safeNextPath(params.get("next")) : "/onboarding");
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
      return go("/invite-only?reason=used");
    }
    if (inviteToken) await clearInviteCookie();
    return go("/onboarding");
  }

  // 3. Not allowed in.
  await supabase.auth.signOut();
  if (inviteToken) await clearInviteCookie();
  return go(inviteCheck && !inviteCheck.ok ? `/invite-only?reason=${inviteCheck.reason}` : "/invite-only");
}
