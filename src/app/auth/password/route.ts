/**
 * Email + password sign-in for automated tests only (see tests/helpers/auth.ts).
 * Never offered in the login UI, and always 404s when NODE_ENV === "production"
 * (which includes every `next build` / Vercel deployment).
 *
 *   POST /auth/password  { email, password }  → 200 { ok: true, redirectTo } + session cookies | 400 | 401 | 404 | 429
 *
 * After signing in it runs the same membership decision as /auth/callback (completeSignIn):
 * existing members go to /today, a new user with a valid `mnemo_invite` cookie gets a profile and
 * goes to /onboarding, anyone else is signed out again (redirectTo /invite-only). The test
 * accounts get their profiles from `npm run db:seed:demo -- --allow-demo`.
 */
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { completeSignIn } from "@/lib/auth/sign-in";
import { createClient } from "@/lib/supabase/server";

const bodySchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(320)),
  password: z.string().min(1).max(200),
});

export async function POST(request: NextRequest) {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Expected { email, password }" }, { status: 400 });

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });
  if (error?.status === 429) {
    // Supabase Auth rate limit (e.g. many parallel e2e logins): say so instead of "wrong password".
    return NextResponse.json({ error: "Rate limited by Supabase Auth" }, { status: 429 });
  }
  if (error || !data.user) return NextResponse.json({ error: "Invalid email or password" }, { status: 401 });
  const redirectTo = await completeSignIn(supabase, {
    id: data.user.id,
    email: data.user.email ?? null,
    metadata: data.user.user_metadata ?? {},
  });
  return NextResponse.json({ ok: true, redirectTo });
}
