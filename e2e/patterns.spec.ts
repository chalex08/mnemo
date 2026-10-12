import { expect, test } from "@playwright/test";
import { loginAs } from "../tests/helpers/auth";
import { captureStudySessions } from "./helpers/study-sessions";
import { cleanupDrillData, patternIdFor, snapshotTemplateItem, templateItemExists, testDb, userIdFor } from "./patterns-drills.helpers";

test("pattern library lists patterns with mastery and filters by category", async ({ page }) => {
  await loginAs(page, "member");
  await page.goto("/patterns");
  await expect(page.getByRole("heading", { level: 1, name: "Patterns" })).toBeVisible();
  const items = page.getByTestId("pattern-item");
  await expect(items.first()).toBeVisible();
  const total = await items.count();
  expect(total).toBeGreaterThanOrEqual(2);
  await expect(items.first().getByLabel(/C\+\+ template: /)).toBeVisible();
  await expect(items.first().getByLabel(/Python 3 template: /)).toBeVisible();

  const filters = page.getByRole("group", { name: /filter by category/i }).getByRole("button");
  await filters.nth(1).click();
  await expect(filters.nth(1)).toHaveAttribute("aria-pressed", "true");
  expect(await items.count()).toBeLessThanOrEqual(total);

  await page.getByRole("button", { name: "List view" }).click();
  await page.getByRole("link", { name: /two pointers/i }).click();
  await expect(page).toHaveURL(/\/patterns\/two-pointers/);
});

test("pattern page shows the template, language pitfalls, problems and adds to the review queue", async ({
  page,
}, testInfo) => {
  const language = testInfo.project.name === "mobile" ? "python" : "cpp";
  const slug = "sliding-window";
  const sql = testDb();
  const since = new Date(Date.now() - 5_000);
  const userId = await userIdFor(sql, "test_member");
  const patternId = await patternIdFor(sql, slug);
  const before = await snapshotTemplateItem(sql, userId, patternId, language);
  const sessionIds = captureStudySessions(page);

  try {
    await loginAs(page, "member");
    await page.goto(`/patterns/${slug}`);
    await expect(page.getByRole("heading", { level: 1, name: /sliding window/i })).toBeVisible();
    await expect(page.getByText("Trigger signals").filter({ visible: true })).toBeVisible();
    await expect(page.locator(".monaco-editor").first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("button", { name: /copy/i }).first()).toBeVisible();

    // Per-item language switch changes the language-specific pitfalls.
    const label = language === "cpp" ? "C++" : "Python 3";
    await page.getByRole("group", { name: "Language", exact: true }).getByRole("button", { name: label }).click();
    await expect(page.getByTestId("language-pitfalls-heading")).toHaveText(`${label} pitfalls`);

    await page.getByRole("switch", { name: /side by side/i }).click();
    await expect(page.locator(".monaco-editor")).toHaveCount(2, { timeout: 30_000 });
    await page.getByRole("switch", { name: /side by side/i }).click();

    await expect(page.getByText(/linked problems/i).filter({ visible: true })).toBeVisible();
    await expect(page.getByRole("link", { name: /drill this template/i })).toHaveAttribute(
      "href",
      `/drills?pattern=${slug}&language=${language}`,
    );

    await page.getByRole("button", { name: /add to review queue/i }).click();
    await expect(page.getByText(/review queue/i).last()).toBeVisible();
    await expect.poll(() => templateItemExists(sql, userId, patternId, language)).toBe(true);

    // Drill-history language filter.
    await page.getByRole("navigation", { name: /filter drill history/i }).getByRole("link", { name: label }).click();
    await expect(page).toHaveURL(new RegExp(`hl=${language}`));
  } finally {
    await cleanupDrillData(sql, { userId, patternId, language, since, before, sessionIds });
    await sql.end();
  }
});

test("unknown pattern shows not found", async ({ page }) => {
  await loginAs(page, "member");
  await page.goto("/patterns/definitely-not-a-pattern");
  await expect(page.getByText("This page doesn't exist")).toBeVisible();
});
