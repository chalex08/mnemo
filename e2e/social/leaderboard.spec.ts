import { expect, test, type Page } from "@playwright/test";
import { loginAs } from "../../tests/helpers/auth";
import { socialDb, uniqueTag, type TempMember } from "./db";

/**
 * /leaderboard for test_member (seeded friends: test_admin, demo_ada, demo_grace).
 * The DB is shared with concurrent sessions, so we only assert on structure, URLs and data
 * this spec creates itself (a unique sprint event and a stranger), all removed afterwards.
 */

// Projects (desktop + mobile) and workers run this file concurrently, each with its own copy of
// this data; the sprint copies are identical apart from the unique name, so assertions use the prefix.
const SPRINT_PREFIX = "E2E lb sprint";
let db: ReturnType<typeof socialDb>;
let stranger: TempMember;

test.beforeAll(async () => {
  db = socialDb();
  stranger = await db.createTempMember("lbstranger");
  // Strangers' data must never show up, however good it is.
  await db.insertEvent(stranger.userId, "sprint_completed", { name: "Stranger sprint", problemsSolved: 999, minutes: 1, language: "cpp" });
  const memberId = await db.userId("test_member");
  await db.insertEvent(memberId, "sprint_completed", {
    name: uniqueTag(SPRINT_PREFIX),
    problemsSolved: 97,
    minutes: 42,
    language: "python",
  });
});

test.afterAll(async () => {
  await db?.cleanup();
});

const tabs = (page: Page) => page.getByRole("navigation", { name: "Leaderboard metric" });
const rankings = (page: Page) => page.getByRole("list", { name: "Rankings" });
const row = (page: Page, name: string) => rankings(page).getByRole("listitem").filter({ hasText: name });

async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
}

test.beforeEach(async ({ page }) => {
  await loginAs(page, "member");
});

test("default tab ranks me (highlighted) and my friends only", async ({ page }) => {
  await page.goto("/leaderboard");
  await expect(page.getByRole("heading", { level: 1, name: "Leaderboard" })).toBeVisible();
  await expect(tabs(page).getByRole("link", { name: "Hours" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { level: 2, name: /Time spent studying · This week/ })).toBeVisible();

  await expect(row(page, "Test Member")).toHaveAttribute("data-viewer", "true");
  await expect(row(page, "Test Admin")).toBeVisible();
  await expect(row(page, "Test Admin")).not.toHaveAttribute("data-viewer", "true");
  await expect(row(page, stranger.displayName)).toHaveCount(0);
  await expectNoHorizontalScroll(page);
});

test("switches metric tabs and toggles via the URL", async ({ page }) => {
  await page.goto("/leaderboard");

  // Hours → All time
  await page.getByRole("group", { name: "Period", exact: true }).getByRole("link", { name: "All time" }).click();
  await expect(page).toHaveURL(/metric=hours&period=all/);
  await expect(page.getByRole("heading", { level: 2, name: /Time spent studying · All time/ })).toBeVisible();

  // Solved (keeps period=all), then Python
  await tabs(page).getByRole("link", { name: "Solved" }).click();
  await expect(page).toHaveURL(/metric=solved&period=all&lang=all/);
  await expect(tabs(page).getByRole("link", { name: "Solved" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { level: 2, name: /Distinct problems solved/ })).toBeVisible();
  await page.getByRole("group", { name: "Language", exact: true }).getByRole("link", { name: "Python" }).click();
  await expect(page).toHaveURL(/metric=solved&period=all&lang=python/);
  await expect(page.getByRole("heading", { level: 2, name: /Distinct problems solved · All time · Python/ })).toBeVisible();
  await expect(row(page, "Test Member")).toBeVisible();

  // Streak: Current → Best ever (no language filter)
  await tabs(page).getByRole("link", { name: "Streak" }).click();
  await expect(page).toHaveURL(/metric=streak&period=current$/);
  await expect(page.getByRole("group", { name: "Language", exact: true })).toHaveCount(0);
  await page.getByRole("group", { name: "Period", exact: true }).getByRole("link", { name: "Best ever" }).click();
  await expect(page).toHaveURL(/metric=streak&period=longest/);
  await expect(page.getByRole("heading", { level: 2, name: /Consecutive days of practice · Best ever/ })).toBeVisible();
  await expect(row(page, "Test Admin")).toBeVisible();

  // Patterns: Combined by default, no period toggle → C++
  await tabs(page).getByRole("link", { name: "Patterns" }).click();
  await expect(page).toHaveURL(/metric=patterns&lang=combined$/);
  await expect(page.getByRole("group", { name: "Period", exact: true })).toHaveCount(0);
  await page.getByRole("group", { name: "Language", exact: true }).getByRole("link", { name: "C++" }).click();
  await expect(page).toHaveURL(/metric=patterns&lang=cpp/);
  await expect(page.getByRole("heading", { level: 2, name: /Patterns mastered · C\+\+/ })).toBeVisible();
  await expect(row(page, "Test Member")).toBeVisible();

  // Best sprint: the C++ filter carries over (sprint supports it), then back to All
  await tabs(page).getByRole("link", { name: "Best sprint" }).click();
  await expect(page).toHaveURL(/metric=sprint&period=all&lang=cpp/);
  await page.getByRole("group", { name: "Language", exact: true }).getByRole("link", { name: "All" }).click();
  await expect(page).toHaveURL(/metric=sprint&period=all&lang=all/);
  await page.getByRole("group", { name: "Period", exact: true }).getByRole("link", { name: "This week" }).click();
  await expect(page).toHaveURL(/metric=sprint&period=week&lang=all/);
  await expect(row(page, "Test Member")).toBeVisible();
  await expectNoHorizontalScroll(page);
});

test("best sprint shows my sprint and ignores strangers", async ({ page }) => {
  await page.goto("/leaderboard?metric=sprint&period=all&lang=python");
  const me = row(page, "Test Member");
  await expect(me).toContainText("97 problems · 42 min");
  await expect(me).toContainText(SPRINT_PREFIX);
  await expect(me).toHaveAttribute("data-viewer", "true");
  await expect(rankings(page)).not.toContainText("Stranger sprint");

  // The C++ filter hides the python sprint.
  await page.getByRole("group", { name: "Language", exact: true }).getByRole("link", { name: "C++" }).click();
  await expect(page).toHaveURL(/lang=cpp/);
  await expect(row(page, "Test Member")).not.toContainText(SPRINT_PREFIX);
});

test("invalid params fall back to defaults", async ({ page }) => {
  await page.goto("/leaderboard?metric=bogus&period=nope&lang=klingon");
  await expect(tabs(page).getByRole("link", { name: "Hours" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { level: 2, name: /Time spent studying · This week/ })).toBeVisible();
  await expect(row(page, "Test Member")).toBeVisible();
});
