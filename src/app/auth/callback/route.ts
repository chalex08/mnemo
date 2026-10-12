/**
 * OAuth / magic-link landing point. Exchanges the PKCE code for a session, then decides
 * membership with completeSignIn (@/lib/auth/sign-in):
 *   existing profile          → sync is_admin → /today (or `next`) | /onboarding
 *   admin email or valid invite → create profile + settings, redeem invite → /onboarding
 *   otherwise                 → sign out → /invite-only[?reason=…]
 */
import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { completeSignIn } from "@/lib/auth/sign-in";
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
  return go(await completeSignIn(supabase, sessionUser, params.get("next")));
}
