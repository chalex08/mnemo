import { expect, test } from "@playwright/test";
import { loginAs } from "../tests/helpers/auth";

/**
 * Signed-in smoke tests using the password test accounts (see tests/helpers/auth.ts).
 * Requires `npm run db:seed:demo` to have created test_admin / test_member.
 */

test("member lands on /today and is bounced from /login", async ({ page }) => {
  await loginAs(page, "member");
  await page.goto("/login");
  await expect(page).toHaveURL(/\/today/);
});

// (app)/loading.tsx streams a 200 before requireAdmin() runs, so check the rendered page,
// not the status code.
const ADMIN_PAGES = [
  { path: "/admin", heading: /^admin$/i },
  { path: "/admin/invites", heading: /invites/i },
];

test("member cannot open the admin pages", async ({ page }) => {
  await loginAs(page, "member");
  for (const { path } of ADMIN_PAGES) {
    await page.goto(path);
    await expect(page.getByText("This page doesn't exist"), path).toBeVisible();
  }
});

test("admin can open the admin pages", async ({ page }) => {
  await loginAs(page, "admin");
  for (const { path, heading } of ADMIN_PAGES) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: heading }), path).toBeVisible();
  }
});

test("login page never offers password sign-in", async ({ browser }) => {
  const page = await browser.newPage();
  await page.goto("/login");
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  await page.close();
});
