import { expect, test } from "@playwright/test";
import { createSql } from "../src/db/client";
import { loginAs } from "../tests/helpers/auth";

/**
 * Mistake log: log → filter → delete, on the shared test_member account.
 * Every row this spec creates carries a unique note; afterAll removes any leftovers by that note.
 */

const notes: string[] = [];

test.afterAll(async () => {
  const url = process.env.DATABASE_URL;
  if (!url || notes.length === 0) return;
  const sql = createSql(url, { max: 1 });
  try {
    await sql`delete from mistakes where note in ${sql(notes)}`;
  } finally {
    await sql.end();
  }
});

test("member logs, filters and deletes a mistake", async ({ page }) => {
  // The shared dev server may be compiling routes for other sessions.
  test.setTimeout(120_000);
  const note = `e2e-mistake-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  notes.push(note);

  await loginAs(page, "member");
  await page.goto("/mistakes");
  await expect(page.getByRole("heading", { level: 1, name: "Mistakes" })).toBeVisible();

  // Log a language-syntax mistake in Python 3.
  await page.getByRole("button", { name: "Log a mistake" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Log a mistake" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("combobox", { name: "Language" }).click();
  await page.getByRole("option", { name: "Python 3", exact: true }).click();
  await dialog.getByRole("combobox", { name: "Category" }).click();
  await page.getByRole("option", { name: "Python 3 syntax" }).click();
  await dialog.getByLabel("Note").fill(note);
  await dialog.getByRole("button", { name: "Save mistake" }).click();
  await expect(dialog).toBeHidden();

  const row = page.getByTestId("mistake-row").filter({ hasText: note });
  await expect(row).toBeVisible();
  await expect(row.getByText("Python 3 syntax")).toBeVisible();
  await expect(row.getByText("Python 3", { exact: true })).toBeVisible(); // LanguageBadge

  // Filter by category (server-side, via the URL).
  await page.getByRole("combobox", { name: "Category" }).click();
  await page.getByRole("option", { name: "Language syntax" }).click();
  await expect(page).toHaveURL(/[?&]category=language_syntax/);
  await expect(row).toBeVisible();

  // A non-matching filter hides it.
  await page.goto("/mistakes?category=off_by_one");
  await expect(page.getByTestId("mistake-row").filter({ hasText: note })).toHaveCount(0);

  // Delete it (with confirmation).
  await page.goto("/mistakes?category=language_syntax");
  await row.getByRole("button", { name: /delete mistake/i }).click();
  const confirm = page.getByRole("alertdialog");
  await confirm.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByTestId("mistake-row").filter({ hasText: note })).toHaveCount(0);
});
