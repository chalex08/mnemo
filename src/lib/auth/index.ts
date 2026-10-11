/**
 * Auth contract for server code (Server Components, Server Actions, Route Handlers).
 *
 *   const user = await getCurrentUser();      // redirects if not signed in / onboarded
 *   const admin = await requireAdmin();       // 404s for non-admins
 *
 * src/proxy.ts does optimistic redirects, but every page/action must still
 * call one of these helpers itself.
 */
import "server-only";
import { cache } from "react";
import { eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { db } from "@/db";
import { profiles } from "@/db/schema";
import type { Profile } from "@/types";
import { getAuthState, getSessionUser, isAdminEmail } from "./state";

export { getSessionUser, isAdminEmail };

export type CurrentUser = {
  id: string;
  email: string | null;
  /** From ADMIN_EMAILS (profiles.is_admin is kept in sync). */
  isAdmin: boolean;
  profile: Profile;
};

const LAST_ACTIVE_INTERVAL_MS = 15 * 60 * 1000;

type Resolved =
  | { status: "signed_out" | "no_profile" | "not_onboarded" }
  | { status: "ok"; user: CurrentUser };

const resolveCurrentUser = cache(async (): Promise<Resolved> => {
  const { sessionUser, profile } = await getAuthState();
  if (!sessionUser) return { status: "signed_out" };
  if (!profile) return { status: "no_profile" };
  if (!profile.onboarded) return { status: "not_onboarded" };

  const isAdmin = isAdminEmail(sessionUser.email);
  const now = new Date();
  const stale = now.getTime() - profile.lastActiveAt.getTime() > LAST_ACTIVE_INTERVAL_MS;
  let current = profile;
  if (stale || profile.isAdmin !== isAdmin) {
    // One cheap UPDATE at most every ~15 minutes (or when admin status changed).
    await db
      .update(profiles)
      .set({ lastActiveAt: now, isAdmin })
      .where(eq(profiles.userId, profile.userId));
    current = { ...profile, lastActiveAt: now, isAdmin };
  }

  return {
    status: "ok",
    user: { id: sessionUser.id, email: sessionUser.email, isAdmin, profile: current },
  };
});

/**
 * The signed-in, onboarded member. Cached per request.
 * No session or no profile → redirect('/login'); not onboarded → redirect('/onboarding').
 */
export async function getCurrentUser(): Promise<CurrentUser> {
  const result = await resolveCurrentUser();
  switch (result.status) {
    case "ok":
      return result.user;
    case "not_onboarded":
      redirect("/onboarding");
    default:
      redirect("/login");
  }
}

/** Like getCurrentUser() but returns null instead of redirecting. */
export async function getCurrentUserOrNull(): Promise<CurrentUser | null> {
  const result = await resolveCurrentUser();
  return result.status === "ok" ? result.user : null;
}

/** getCurrentUser(), then notFound() unless the user is an admin. */
export async function requireAdmin(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user.isAdmin) notFound();
  return user;
}
