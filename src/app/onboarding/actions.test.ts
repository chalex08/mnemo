import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db", async () => (await import("@/test/db")).createDbModule());

// Only the Supabase session lookup is stubbed; invites, membership, onboarding and friendships
// run for real against PGlite.
const session = vi.hoisted(() => ({ user: null as null | { id: string; email: string | null; metadata: Record<string, unknown> } }));
vi.mock("@/lib/auth/state", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/state")>();
  return {
    ...actual,
    getAuthState: async () => {
      if (!session.user) return { sessionUser: null, profile: null };
      return { sessionUser: session.user, profile: await actual.getProfileByUserId(session.user.id) };
    },
  };
});
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  cache: <T,>(fn: T) => fn,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
const redirects = vi.hoisted(() => [] as string[]);
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    redirects.push(to);
    throw new Error(`NEXT_REDIRECT:${to}`);
  },
}));

import { db } from "@/db";
import { activityEvents, invites, profiles } from "@/db/schema";
import { createInvite, validateInvite } from "@/lib/auth/invites";
import { createMemberProfile } from "@/lib/auth/membership";
import { areFriends } from "@/lib/social";
import { createTestUser, resetDb } from "@/test/db";
import { completeOnboardingAction } from "./actions";

beforeEach(async () => {
  await resetDb(db);
  session.user = null;
  redirects.length = 0;
});

async function newAuthUser(email: string) {
  const id = crypto.randomUUID();
  await db.execute(`insert into auth.users (id, email) values ('${id}', '${email}')`);
  return { id, email, metadata: { full_name: "New Friend" } };
}

function form(username: string) {
  const f = new FormData();
  f.set("username", username);
  f.set("displayName", "New Friend");
  f.set("bio", "");
  f.set("preferredLanguage", "python");
  return f;
}

describe("joining via an invite", () => {
  it("makes the new member and their inviter friends when onboarding completes", async () => {
    const admin = await createTestUser(db, { isAdmin: true });
    const invite = await createInvite({ createdBy: admin.userId, note: "for a friend", expiresInDays: 14 });

    // The invitee signs in with a valid invite: profile created, invite redeemed (auth callback path).
    expect((await validateInvite(invite.token)).ok).toBe(true);
    const invitee = await newAuthUser("friend@example.com");
    expect(await createMemberProfile({ sessionUser: invitee, isAdmin: false, invite })).toBe(true);
    const [profile] = await db.select().from(profiles).where(eq(profiles.userId, invitee.id));
    expect(profile).toMatchObject({ invitedBy: admin.userId, onboarded: false });
    const [used] = await db.select().from(invites).where(eq(invites.id, invite.id));
    expect(used.usedBy).toBe(invitee.id);
    expect((await validateInvite(invite.token)).ok).toBe(false); // single use

    // Not friends until onboarding is done (so the friendship appears with a real username).
    expect(await areFriends(admin.userId, invitee.id)).toBe(false);

    session.user = invitee;
    await expect(completeOnboardingAction({}, form("new_friend"))).rejects.toThrow("NEXT_REDIRECT:/today");
    expect(await areFriends(admin.userId, invitee.id)).toBe(true);
    expect(await areFriends(invitee.id, admin.userId)).toBe(true);

    const joined = await db.select().from(activityEvents).where(eq(activityEvents.userId, invitee.id));
    expect(joined.map((e) => [e.type, e.payload])).toEqual([["joined", { invitedBy: admin.userId }]]);
  });

  it("befriends nobody for a member without an inviter (e.g. an ADMIN_EMAILS sign-in)", async () => {
    const someone = await createTestUser(db);
    const adminUser = await newAuthUser("owner@example.com");
    await createMemberProfile({ sessionUser: adminUser, isAdmin: true, invite: null });
    session.user = adminUser;
    await expect(completeOnboardingAction({}, form("the_owner"))).rejects.toThrow("NEXT_REDIRECT:/today");
    expect(await areFriends(someone.userId, adminUser.id)).toBe(false);
  });
});
