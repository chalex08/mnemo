import "server-only";
import { cache } from "react";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { profiles } from "@/db/schema";
import { createClient } from "@/lib/supabase/server";
import type { Profile } from "@/types";

export type SessionUser = {
  id: string;
  email: string | null;
  metadata: Record<string, unknown>;
};

/**
 * Comma-separated ADMIN_EMAILS env var, compared case-insensitively.
 * ADMIN_EMAILS is the source of truth for admin rights.
 */
export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const wanted = email.trim().toLowerCase();
  return (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
    .includes(wanted);
}

/** Verified Supabase user for this request (JWT checked via getClaims), or null. Never redirects. */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims?.sub) return null;
  return {
    id: claims.sub,
    email: typeof claims.email === "string" ? claims.email : null,
    metadata: (claims.user_metadata ?? {}) as Record<string, unknown>,
  };
});

/** Profile row for a user id (cached per request). */
export const getProfileByUserId = cache(async (userId: string): Promise<Profile | null> => {
  const [profile] = await db.select().from(profiles).where(eq(profiles.userId, userId)).limit(1);
  return profile ?? null;
});

/**
 * Session + profile without any redirects — for pages that must work in
 * in-between states (e.g. /onboarding, where the profile isn't onboarded yet).
 */
export const getAuthState = cache(
  async (): Promise<{ sessionUser: SessionUser | null; profile: Profile | null }> => {
    const sessionUser = await getSessionUser();
    if (!sessionUser) return { sessionUser: null, profile: null };
    return { sessionUser, profile: await getProfileByUserId(sessionUser.id) };
  },
);
