import { randomBytes, randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createSql } from "../src/db/client";
import { loginAs } from "../tests/helpers/auth";

/**
 * Real invite round trip: test_admin creates an invite in /admin/invites, a brand-new person opens
 * the link, signs in, onboards, and both sides see each other as friends (auto-friend on join).
 *
 * The newcomer is a temporary Supabase auth user (confirmed email + password) inserted with SQL so
 * no email is sent; sign-in goes through /auth/password, which runs the same membership decision
 * as /auth/callback. Cleanup deletes that auth user (its profile and all its data cascade) and the
 * invite. Desktop only: one round trip is enough.
 */
test.skip(({ isMobile }) => isMobile, "one round trip is enough");

const sql = () => createSql(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });

test("an invited friend signs in, onboards and is auto-friended with the inviter", async ({ browser, page }) => {
  test.setTimeout(120_000);
  const db = sql();
  const newUserId = randomUUID();
  const email = `e2e-invite-${Date.now()}-${randomBytes(3).toString("hex")}@example.test`;
  const password = `pw-${randomBytes(12).toString("hex")}`;
  const username = `e2e_${randomBytes(4).toString("hex")}`;
  const note = `e2e invite ${username}`;

  try {
    // 1. The admin creates an invite.
    await loginAs(page, "admin");
    await page.goto("/admin/invites");
    await page.getByLabel("Note").fill(note);
    await page.getByRole("button", { name: "Create invite" }).click();
    const link = await page.locator("code", { hasText: "/invite/" }).first().innerText();
    const token = link.split("/invite/")[1];
    expect(token).toMatch(/^[A-Za-z0-9_-]{20,}$/);

    // 2. A temporary auth user that has never signed in to Mnemo.
    await db`
      insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
                              raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                              -- Supabase Auth can't read NULLs in these token columns: use empty strings.
                              confirmation_token, recovery_token, email_change, email_change_token_new,
                              email_change_token_current, phone_change, phone_change_token, reauthentication_token)
      values (${newUserId}, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', ${email},
              extensions.crypt(${password}, extensions.gen_salt('bf')), now(),
              '{"provider":"email","providers":["email"]}', '{"full_name":"Invited Friend"}', now(), now(),
              '', '', '', '', '', '', '', '')`;
    await db`
      insert into auth.identities (id, user_id, provider_id, provider, identity_data, created_at, updated_at)
      values (${randomUUID()}, ${newUserId}, ${newUserId}, 'email',
              ${db.json({ sub: newUserId, email, email_verified: true })}, now(), now())`;

    // 3. Without the invite, signing in is turned away.
    const stranger = await browser.newContext();
    const strangerPage = await stranger.newPage();
    const denied = await strangerPage.request.post("/auth/password", { data: { email, password } });
    expect(await denied.json()).toMatchObject({ ok: true, redirectTo: "/invite-only" });
    await stranger.close();

    // 4. With the invite: open the link, continue to sign in, sign in → onboarding.
    const friend = await browser.newContext();
    const friendPage = await friend.newPage();
    await friendPage.goto(`/invite/${token}`);
    await friendPage.getByRole("button", { name: "Continue to sign in" }).click();
    await friendPage.waitForURL(/\/login/);
    const signedIn = await friendPage.request.post("/auth/password", { data: { email, password } });
    expect(await signedIn.json()).toMatchObject({ ok: true, redirectTo: "/onboarding" });

    await friendPage.goto("/onboarding");
    await friendPage.getByLabel("Username").fill(username);
    await friendPage.getByLabel("Display name").fill("Invited Friend");
    await friendPage.getByRole("button", { name: "Start learning" }).click();
    await friendPage.waitForURL(/\/today/);

    // 5. The invite is used up, and the two are friends on both sides.
    const [invite] = await db`select used_by from invites where token = ${token}`;
    expect(invite.used_by).toBe(newUserId);
    await friendPage.goto("/friends");
    await expect(friendPage.getByRole("main").getByRole("link", { name: /Test Admin/i }).first()).toBeVisible();
    await page.goto("/friends");
    await expect(page.getByRole("main").getByRole("link", { name: /Invited Friend/ }).first()).toBeVisible();

    // A used invite is rejected for anyone else.
    const late = await browser.newContext();
    const latePage = await late.newPage();
    await latePage.goto(`/invite/${token}`);
    await expect(latePage.getByText(/isn.t valid/i)).toBeVisible();
    await late.close();
    await friend.close();
  } finally {
    await db`delete from invites where note = ${note}`;
    await db`delete from auth.users where id = ${newUserId}`; // profile and data cascade
    await db.end();
  }
});
