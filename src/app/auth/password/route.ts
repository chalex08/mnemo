/**
 * Email + password sign-in for automated tests only (see tests/helpers/auth.ts).
 * Never offered in the login UI, and always 404s when NODE_ENV === "production"
 * (which includes every `next build` / Vercel deployment).
 *
 *   POST /auth/password  { email, password }  → 200 { ok: true } + session cookies | 400 | 401 | 404
 *
 * It only signs in: membership is not created here, so the user must already have a
 * profile (`npm run db:seed:demo` creates them for the test accounts).
 */
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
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
  const { error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });
  if (error) return NextResponse.json({ error: "Invalid email or password" }, { status: 401 });
  return NextResponse.json({ ok: true });
}
