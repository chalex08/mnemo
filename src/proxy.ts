/**
 * Optimistic auth layer (runs before every page/action request, Node.js runtime).
 * Pages and actions still authorize themselves via @/lib/auth.
 *
 * - Refreshes the Supabase session cookie.
 * - Public: /, /login, /invite/*, /invite-only, /auth/*.
 * - Signed out on a private path → /login?next=<path>.
 * - Signed in without a profile (rejected or removed) → sign out → /invite-only.
 * - Not onboarded → /onboarding. Onboarded on /, /login or /onboarding → /today.
 */
import { eq } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { db } from "@/db";
import { profiles } from "@/db/schema";
import { updateSession } from "@/lib/supabase/proxy";

function isPublicPath(pathname: string): boolean {
  return (
    pathname === "/" ||
    pathname === "/login" ||
    pathname === "/invite-only" ||
    pathname.startsWith("/invite/") ||
    pathname.startsWith("/auth/")
  );
}

const SIGNED_IN_HOME = "/today";
const BOUNCE_TO_HOME = new Set(["/", "/login", "/onboarding"]);

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const session = await updateSession(request);

  // Auth endpoints (e.g. /auth/callback) make their own decisions.
  if (pathname.startsWith("/auth/")) return session.next();

  if (!session.user) {
    if (isPublicPath(pathname)) return session.next();
    return session.redirect(`/login?next=${encodeURIComponent(pathname + search)}`);
  }

  // One small indexed query. Proxy runs on Node.js in Next 16, so postgres-js works here.
  const [profile] = await db
    .select({ onboarded: profiles.onboarded })
    .from(profiles)
    .where(eq(profiles.userId, session.user.id))
    .limit(1);

  if (!profile) {
    await session.signOut();
    return isPublicPath(pathname) ? session.next() : session.redirect("/invite-only");
  }

  if (!profile.onboarded) {
    return pathname === "/onboarding" ? session.next() : session.redirect("/onboarding");
  }

  if (BOUNCE_TO_HOME.has(pathname)) return session.redirect(SIGNED_IN_HOME);
  return session.next();
}

export const config = {
  matcher: [
    // Everything except static assets and image optimisation.
    "/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|manifest.webmanifest|images/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|txt|xml|woff2?)$).*)",
  ],
};
