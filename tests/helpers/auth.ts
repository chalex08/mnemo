import { expect, type BrowserContext, type Page } from "@playwright/test";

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

type Cookies = Awaited<ReturnType<BrowserContext["cookies"]>>;

/**
 * Supabase session cookies per role, reused for the life of a Playwright worker: Supabase Auth
 * rate-limits password sign-ins, and a full run would otherwise sign in a few hundred times.
 * Access tokens last an hour, longer than any run.
 */
const sessions = new Map<TestRole, Cookies>();

export async function loginAs(page: Page, role: TestRole): Promise<void> {
  const cached = sessions.get(role);
  if (cached) {
    await page.context().addCookies(cached);
    await page.goto("/today");
    if (new URL(page.url()).pathname === "/today") return;
    sessions.delete(role); // expired or signed out elsewhere: sign in again below
    await page.context().clearCookies();
  }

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
  sessions.set(role, (await page.context().cookies()).filter((c) => c.name.startsWith("sb-")));
}
