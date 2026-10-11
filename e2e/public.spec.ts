import { expect, test } from "@playwright/test";

/**
 * Signed-out smoke tests. They need a running app with a valid .env.local but no signed-in user.
 */

/** Every authenticated route; signed-out visitors must be bounced to /login. */
const PROTECTED_ROUTES = [
  "/today",
  "/patterns",
  "/patterns/two-pointers",
  "/drills",
  "/problems",
  "/problems/two-sum",
  "/sprints",
  "/flashcards",
  "/mock",
  "/mistakes",
  "/dashboard",
  "/friends",
  "/feed",
  "/leaderboard",
  "/challenges",
  "/u/someone",
  "/settings",
  "/admin",
  "/admin/invites",
  "/onboarding",
];

test("landing page loads", async ({ page }) => {
  const response = await page.goto("/");
  expect(response?.ok()).toBe(true);
  await expect(page.getByText(/mnemo/i).first()).toBeVisible();
});

test("login page shows GitHub sign-in and email field", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("button", { name: /github/i })).toBeVisible();
  await expect(page.getByLabel(/email/i).or(page.getByRole("textbox", { name: /email/i })).first()).toBeVisible();
});

for (const route of PROTECTED_ROUTES) {
  test(`${route} redirects to /login when signed out`, async ({ page }) => {
    await page.goto(route);
    await expect(page).toHaveURL(/\/login(\?|$)/);
  });
}

test("unknown invite token shows the invalid-invite message", async ({ page }) => {
  await page.goto("/invite/bogus-token");
  await expect(page.getByText(/isn['’]t valid/i).first()).toBeVisible();
});

test("/invite-only renders", async ({ page }) => {
  const response = await page.goto("/invite-only");
  expect(response?.ok()).toBe(true);
  await expect(page).toHaveURL(/\/invite-only/);
  await expect(page.locator("body")).not.toBeEmpty();
});
