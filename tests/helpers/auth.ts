import { expect, type Page } from "@playwright/test";

/**
 * Shared Playwright sign-in for the two password-enabled test accounts.
 *
 *   await loginAs(page, "admin");   // TEST_ADMIN_EMAIL / TEST_ADMIN_PASSWORD
 *   await loginAs(page, "member");  // TEST_MEMBER_EMAIL / TEST_MEMBER_PASSWORD
 *
 * Calls POST /auth/password (dev/test only — it 404s when NODE_ENV=production), which sets the
 * Supabase session cookies on the page's browser context, then opens /today. Credentials come
 * from .env.local (loaded by playwright.config.ts). The accounts need profiles: run
 * `npm run db:seed:demo` once.
 */
export type TestRole = "admin" | "member";

function credentials(role: TestRole) {
  const prefix = role === "admin" ? "TEST_ADMIN" : "TEST_MEMBER";
  const email = process.env[`${prefix}_EMAIL`];
  const password = process.env[`${prefix}_PASSWORD`];
  if (!email || !password) throw new Error(`${prefix}_EMAIL and ${prefix}_PASSWORD must be set in .env.local`);
  return { email, password };
}

export async function loginAs(page: Page, role: TestRole): Promise<void> {
  let res = await page.request.post("/auth/password", { data: credentials(role) });
  // Supabase Auth rate-limits sign-ins; many parallel tests can hit it. Back off and retry.
  for (let attempt = 1; res.status() === 429 && attempt <= 5; attempt++) {
    await page.waitForTimeout(2_000 * attempt);
    res = await page.request.post("/auth/password", { data: credentials(role) });
  }
  if (!res.ok()) {
    const hint =
      res.status() === 404
        ? "password sign-in is disabled in production builds — run against `npm run dev`"
        : res.status() === 401
          ? "wrong TEST_*_EMAIL / TEST_*_PASSWORD"
          : res.status() === 429
            ? "Supabase Auth rate limit — run with fewer workers"
            : "unexpected response";
    throw new Error(`loginAs(${role}) failed with HTTP ${res.status()}: ${hint}`);
  }
  await page.goto("/today");
  // A missing profile bounces to /invite-only, a non-onboarded one to /onboarding.
  await expect(page, `loginAs(${role}): signed in but not onboarded — run npm run db:seed:demo`).toHaveURL(/\/today/);
}
