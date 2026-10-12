import { expect, test } from "@playwright/test";
import { loginAs } from "../tests/helpers/auth";
import { closeTestDb, deleteStudySessionsById, profileId, testDb } from "./helpers/practice-db";
import { captureStudySessions } from "./helpers/study-sessions";

/**
 * Flashcards: overview, browser (create / search / delete a custom card) and study mode.
 * Every card this file creates has a front starting with RUN (unique per worker), and afterAll
 * deletes exactly those cards plus test_member's review items for them, and the study sessions
 * this file's pages started (captured by id).
 */
const sessionIds: string[] = [];
test.beforeEach(({ page }) => {
  captureStudySessions(page, sessionIds);
});

const RUN = `e2e-fc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

test.afterAll(async () => {
  const sql = testDb();
  const userId = await profileId("test_member");
  const pattern = `${RUN}%`;
  await sql`
    delete from review_items
    where user_id = ${userId} and item_type = 'flashcard'
      and ref_id in (select id from flashcards where created_by = ${userId} and front like ${pattern})`;
  await sql`delete from flashcards where created_by = ${userId} and front like ${pattern}`;
  await deleteStudySessionsById(userId, sessionIds);
  await closeTestDb();
});

test("overview lists the decks", async ({ page }) => {
  await loginAs(page, "member");
  await page.goto("/flashcards");
  await expect(page.getByRole("heading", { level: 1, name: "Flashcards" })).toBeVisible();
  for (const name of [/^Trigger/, /^C\+\+ syntax/, /^Python 3 syntax/, /^Python 2 syntax/, /^Complexity/]) {
    await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
  }
  await expect(page.getByRole("link", { name: /Study all due/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Browse cards/ })).toBeVisible();
});

test("browser: create, search and delete a custom card", async ({ page }) => {
  const front = `${RUN} browse card`;
  await loginAs(page, "member");
  await page.goto("/flashcards/browse");

  await page.getByRole("button", { name: "New card" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "New custom card" })).toBeVisible();
  // Default deck is syntax with the global language preselected.
  await expect(dialog.getByRole("group", { name: "Language" })).toBeVisible();
  await dialog.getByLabel("Front").fill(front);
  await dialog.getByLabel("Back").fill("reverse(s.begin(), s.end());");
  await dialog.getByRole("button", { name: "Create card" }).click();
  await expect(page.getByText("Card created")).toBeVisible();
  await expect(dialog).toBeHidden();

  await page.getByRole("searchbox", { name: "Search cards" }).fill(RUN);
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page).toHaveURL(/[?&]q=/);
  const row = page.locator("#main").getByTestId("flashcard-row").filter({ hasText: front });
  await expect(row).toHaveCount(1);
  await expect(row.getByText("Mine")).toBeVisible();

  await row.getByRole("button", { name: /^Delete card:/ }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("Card deleted")).toBeVisible();
  await expect(page.locator("#main").getByTestId("flashcard-row").filter({ hasText: front })).toHaveCount(0);
});

test("study mode: flip and rate a card", async ({ page }) => {
  const userId = await profileId("test_member");
  const front = `${RUN} study card`;
  await testDb()`
    insert into flashcards (deck, front, back, created_by)
    values ('complexity', ${front}, 'O(log n) per push/pop', ${userId})`;

  await loginAs(page, "member");
  await page.goto("/flashcards/study?deck=complexity&mine=1");
  const card = page.locator("#main").getByTestId("flashcard");
  await expect(card).toBeVisible();
  await expect(page.locator("#main").getByTestId("study-progress")).toHaveText(/Card 1 of \d+/);
  await expect(page.getByRole("group", { name: "Rate your recall" })).toHaveCount(0);

  await page.getByRole("button", { name: "Show answer" }).click();
  await expect(card).toHaveAttribute("data-flipped", "true");
  const rating = page.getByRole("group", { name: "Rate your recall" });
  await expect(rating).toBeVisible();
  await rating.getByRole("button", { name: /Good/ }).click();

  // Either the next card (other cards of this account may be queued) or the summary.
  const summary = page.locator("#main").getByTestId("study-summary");
  await expect(summary.or(page.locator("#main").getByTestId("study-progress").filter({ hasText: /Card 2 of/ }))).toBeVisible();
  if (!(await summary.isVisible())) await page.getByRole("button", { name: "End session" }).click();
  await expect(summary).toContainText("1 review");
});
