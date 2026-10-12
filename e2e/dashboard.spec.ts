import { expect, test } from "@playwright/test";

import { loginAs } from "../tests/helpers/auth";
import { closeSql, firstPattern } from "./review-fixtures";

/**
 * /dashboard (feature 9). The test accounts' history is shared with other parallel test runs,
 * so these assert on structure and navigation, not on exact numbers (the formulas are unit-tested).
 */

test.afterAll(async () => {
  await closeSql();
});

const SECTIONS = ["Pattern mastery", "Weakest patterns", "Study time", "Review forecast", "By language", "Mistakes"];

test("member sees every dashboard section and can switch mastery views", async ({ page }) => {
  const pattern = await firstPattern();
  await loginAs(page, "member");
  await page.goto("/dashboard");

  await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
  const main = page.locator("main");
  for (const name of SECTIONS) {
    await expect(main.locator('[data-slot="card-title"]').filter({ hasText: name, visible: true }).first()).toBeVisible();
  }

  // Heatmap tiles link to the pattern pages.
  await expect(main.locator(`a[href="/patterns/${pattern.slug}"]`).filter({ visible: true }).first()).toBeVisible();

  const views = page.getByRole("navigation", { name: "Mastery view" });
  for (const [label, view] of [
    ["C++", "cpp"],
    ["Python 3", "python"],
    ["Combined", "combined"],
  ] as const) {
    await views.getByRole("link", { name: label, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`view=${view}`));
    await expect(views.getByRole("link", { name: label, exact: true })).toHaveAttribute("aria-current", "page");
  }
});

test("dashboard has no horizontal scroll", async ({ page }) => {
  await loginAs(page, "member");
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
