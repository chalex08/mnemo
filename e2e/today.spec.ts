import { expect, test, type Locator, type Page } from "@playwright/test";

import { loginAs } from "../tests/helpers/auth";
import {
  closeSql,
  createDueFlashcard,
  createDueRecognition,
  createPendingChallenge,
  sql,
  userIdFor,
} from "./review-fixtures";

/**
 * /today (features 7 and 8). Each test creates its own uniquely named rows for test_member and
 * deletes them afterwards. Other runs may add due items to the same account at the same time, so
 * the reviewers skip ahead until they reach the item this test created. Locators target visible,
 * accessible regions: Next may keep a hidden copy of the previous render (e.g. after the
 * time-zone refresh) in the DOM.
 */

test.afterAll(async () => {
  await closeSql();
});

/** Clicks Skip in `section` until `target` is shown (other runs' items may come first). */
async function skipUntil(section: Locator, target: Locator, maxSkips = 100) {
  for (let i = 0; i < maxSkips; i++) {
    if (await target.isVisible()) return;
    await section.getByRole("button", { name: "Skip" }).click();
  }
  await expect(target).toBeVisible();
}

async function openToday(page: Page) {
  await loginAs(page, "member");
  await page.goto("/today?languages=both");
  await expect(page.getByRole("heading", { level: 1, name: "Today" })).toBeVisible();
}

test("reviews a due flashcard inline", async ({ page, isMobile }) => {
  const userId = await userIdFor("test_member");
  const card = await createDueFlashcard(userId);
  try {
    await openToday(page);
    const section = page.getByRole("region", { name: "Flashcards" });
    const front = section.getByText(card.front, { exact: true });
    await skipUntil(section, front);

    if (isMobile) await section.getByRole("button", { name: /show answer/i }).click();
    else await page.keyboard.press("Space");
    await expect(section.getByText(card.back, { exact: true })).toBeVisible();

    if (isMobile) await section.getByRole("button", { name: /good/i }).click();
    else await page.keyboard.press("3");
    await expect(front).toBeHidden();

    await expect
      .poll(async () => {
        const rows = await sql()`select rating from review_logs where review_item_id = ${card.reviewItemId}`;
        return rows.map((r) => r.rating);
      })
      .toEqual(["good"]);
  } finally {
    await card.cleanup();
  }
});

test("answers a recognition item by picking the pattern", async ({ page }) => {
  const userId = await userIdFor("test_member");
  const item = await createDueRecognition(userId);
  try {
    await openToday(page);
    const section = page.getByRole("region", { name: "Recognition" });
    await skipUntil(section, section.getByText(item.summary, { exact: true }));

    await section.getByLabel("Search patterns").fill(item.pattern.name);
    await section.getByRole("option", { name: item.pattern.name, exact: true }).click();
    await expect(section.getByText("Correct!")).toBeVisible();

    await expect
      .poll(async () => {
        const rows = await sql()`select correct from recognition_attempts where item_id = ${item.itemId}`;
        return rows.map((r) => r.correct);
      })
      .toEqual([true]);
  } finally {
    await item.cleanup();
  }
});

test("shows a callout for pending challenges", async ({ page }) => {
  const [member, admin] = await Promise.all([userIdFor("test_member"), userIdFor("test_admin")]);
  const challenge = await createPendingChallenge(admin, member);
  try {
    await openToday(page);
    const callout = page.getByRole("status").filter({ hasText: /pending challenges? from friends/ });
    await expect(callout).toBeVisible();
    await expect(callout.getByRole("link", { name: "View" })).toHaveAttribute("href", "/challenges");
  } finally {
    await challenge.cleanup();
  }
});

test("language filter switches between the global language and both", async ({ page }) => {
  await loginAs(page, "member");
  await page.goto("/today");
  const filter = page.getByRole("navigation", { name: "Language filter" });
  await filter.getByRole("link", { name: "Both languages" }).click();
  await expect(page).toHaveURL(/languages=both/);
  await expect(filter.getByRole("link", { name: "Both languages" })).toHaveAttribute("aria-current", "page");
});

test("builds a session plan that starts with due reviews", async ({ page }) => {
  const userId = await userIdFor("test_member");
  const card = await createDueFlashcard(userId);
  try {
    await openToday(page);
    const builder = page.locator("#session-builder").filter({ visible: true });
    await builder.getByRole("button", { name: "20 min" }).click();
    await builder.getByRole("button", { name: "Both", exact: true }).click();
    await builder.getByRole("button", { name: /generate plan|rebuild plan/i }).click();

    const plan = builder.getByRole("region", { name: "Session plan" });
    await expect(plan).toBeVisible();
    await expect(plan.getByText(/^Review \d+ flashcards?$/)).toBeVisible();
    await expect(plan.getByText(/of \d+ done/)).toBeVisible();

    // Manual check-off works and survives a reload (stored for the day).
    const step = plan.getByRole("checkbox").first();
    if ((await step.getAttribute("aria-checked")) === "false" && (await step.isEnabled())) {
      await step.click();
      await expect(step).toHaveAttribute("aria-checked", "true");
      await page.reload();
      await expect(builder.getByRole("region", { name: "Session plan" }).getByRole("checkbox").first()).toHaveAttribute(
        "aria-checked",
        "true",
      );
    }
  } finally {
    await card.cleanup();
  }
});

test("today has no horizontal scroll", async ({ page }) => {
  await openToday(page);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
