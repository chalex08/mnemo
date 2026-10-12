import { expect, test, type Page } from "@playwright/test";
import { loginAs } from "../tests/helpers/auth";

/**
 * /problems list. Read-only: relies on the seeded content (db:seed, 150 problems) and never writes
 * data, since other sessions share the test accounts and database. The list shows 50 rows per page,
 * so tests that need a specific problem narrow the list with ?q= first.
 */

const TWO_SUM = "two-sum-ii-input-array-is-sorted";
const LONGEST = "longest-substring-without-repeating-characters";

const rows = (page: Page) => page.locator('[data-testid="problem-row"]:visible');
const row = (page: Page, slug: string) => page.locator(`[data-testid="problem-row"][data-slug="${slug}"]:visible`);

/** On mobile the filters live in a bottom sheet. */
async function openFilters(page: Page, isMobile: boolean) {
  if (isMobile) await page.getByRole("button", { name: /^filters/i }).click();
}

/** Closes the mobile filter sheet with its Close button. */
async function closeFilters(page: Page, isMobile: boolean) {
  if (!isMobile) return;
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(sheet).toBeHidden();
}

async function pick(page: Page, combobox: string, option: string) {
  await page.getByRole("combobox", { name: combobox }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

test.beforeEach(async ({ page }) => {
  await loginAs(page, "member");
});

test("shows the problems heading, a page of rows, counts and pagination", async ({ page }) => {
  await page.goto("/problems");
  await expect(page.getByRole("heading", { level: 1, name: "Problems" })).toBeVisible();
  await expect(page.getByTestId("problem-count")).toHaveText(/^\d+ of \d+ problems · \d+ due$/);
  await expect(rows(page)).toHaveCount(50);
  const pagination = page.getByRole("navigation", { name: "Pagination" });
  await expect(pagination).toContainText(/Page 1 of \d+/);
  await pagination.getByRole("button", { name: "Next" }).click();
  await expect(pagination).toContainText(/Page 2 of \d+/);
});

test("search filters by title and syncs the URL", async ({ page }) => {
  await page.goto("/problems");
  await page.getByRole("searchbox", { name: "Search problems" }).fill("longest substring");
  await expect(row(page, LONGEST)).toBeVisible();
  await expect(row(page, TWO_SUM)).toHaveCount(0);
  await expect(page).toHaveURL(/[?&]q=longest\+substring/);

  await page.getByRole("searchbox", { name: "Search problems" }).fill("zzz-no-such-problem");
  await expect(rows(page)).toHaveCount(0);
  await expect(page.getByText("No problems match")).toBeVisible();
});

test("difficulty filter narrows the list", async ({ page, isMobile }) => {
  // Narrow to one known medium problem first (the full list is paginated).
  await page.goto("/problems?q=two+sum+ii");
  await expect(row(page, TWO_SUM)).toBeVisible();

  await openFilters(page, isMobile);
  await pick(page, "Difficulty", "Hard");
  await closeFilters(page, isMobile);
  await expect(row(page, TWO_SUM)).toHaveCount(0);
  await expect(page).toHaveURL(/[?&]difficulty=hard/);
  // Every remaining row is hard.
  for (const badge of await rows(page).getByText(/^(Easy|Medium|Hard)$/).all()) await expect(badge).toHaveText("Hard");

  await openFilters(page, isMobile);
  await pick(page, "Difficulty", "Medium");
  await closeFilters(page, isMobile);
  await expect(row(page, TWO_SUM)).toBeVisible();
  await expect(page).toHaveURL(/[?&]difficulty=medium/);
});

test("status filter is read from the URL", async ({ page, isMobile }) => {
  await page.goto("/problems?status=unattempted&lang=python");
  await expect(page.getByRole("heading", { level: 1, name: "Problems" })).toBeVisible();
  // The per-list switcher (the shell's global one is labelled "Preferred language").
  await expect(
    page.getByRole("group", { name: "Language", exact: true }).getByRole("button", { name: "Python 3", pressed: true }),
  ).toBeVisible();

  await openFilters(page, isMobile);
  await expect(page.getByRole("combobox", { name: "Status" })).toHaveText(/Unattempted/);
  await closeFilters(page, isMobile);

  // Every visible row is unattempted in Python 3 (or nothing matches).
  const statuses = rows(page).locator('[data-testid="problem-status"]');
  const count = await statuses.count();
  if (count === 0) {
    await expect(page.getByText("No problems match")).toBeVisible();
  } else {
    for (let i = 0; i < count; i++) await expect(statuses.nth(i)).toHaveAttribute("data-status", "unattempted");
  }
});

test("row title links to the problem page", async ({ page }) => {
  await page.goto("/problems?q=two+sum+ii");
  await row(page, TWO_SUM).getByRole("link", { name: "Two Sum II - Input Array Is Sorted" }).click();
  await expect(page).toHaveURL(new RegExp(`/problems/${TWO_SUM}$`));
});
