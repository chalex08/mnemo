import { expect, test } from "@playwright/test";

import { loginAs } from "../tests/helpers/auth";
import { closeTestDb, deleteMockActivity, deleteStudySessionsById, profileId, testDb } from "./helpers/practice-db";
import { captureStudySessions } from "./helpers/study-sessions";

/**
 * Mock assessment happy path for test_member: configure → mark one problem done → finish →
 * debrief (patterns revealed) → save guess + insight → history.
 *
 * Cleanup removes only what this test created: its mock_sessions row, the mock attempts listed in
 * its results, the mock_completed events for that mock and the study sessions this page started.
 * Review items/logs written by finishing the mock can't be separated from other tests' reviews of
 * the same problems, so they are left in place.
 */
const createdMockIds: string[] = [];
const createdSessionIds: string[] = [];

test.afterAll(async () => {
  const sql = testDb();
  const userId = await profileId("test_member");
  for (const id of createdMockIds) {
    const [row] = await sql`select results from mock_sessions where id = ${id} and user_id = ${userId}`;
    const results = (row?.results ?? []) as { attemptId?: string }[];
    const attemptIds = results.flatMap((r) => (r.attemptId ? [r.attemptId] : []));
    if (attemptIds.length) {
      await sql`delete from attempts where user_id = ${userId} and is_mock = true and id in ${sql(attemptIds)}`;
    }
    await sql`delete from mock_sessions where id = ${id} and user_id = ${userId}`;
  }
  await deleteMockActivity(userId, createdMockIds);
  await deleteStudySessionsById(userId, createdSessionIds);
  await closeTestDb();
});

test("member runs a mock and reviews it in the debrief", async ({ page }) => {
  test.setTimeout(120_000);
  captureStudySessions(page, createdSessionIds);
  await loginAs(page, "member");
  await page.goto("/mock");
  await expect(page.getByRole("heading", { level: 1, name: "Mock interview" })).toBeVisible();

  // Configure: 2 problems, source Mix.
  await page.getByRole("group", { name: "Number of problems" }).getByRole("button", { name: "2" }).click();
  await page.getByRole("combobox", { name: "Source" }).click();
  await page.getByRole("option", { name: /^Mix/ }).click();
  await page.getByRole("button", { name: "Start mock" }).click();

  await page.waitForURL(/\/mock\/[0-9a-f-]{36}$/);
  const mockId = new URL(page.url()).pathname.split("/").pop()!;
  createdMockIds.push(mockId);

  await expect(page.getByRole("heading", { level: 1, name: "Mock in progress" })).toBeVisible();
  const cards = page.getByTestId("mock-problem");
  await expect(cards).toHaveCount(2);
  await expect(page.getByRole("timer", { name: "Mock time remaining" })).toBeVisible();
  // Patterns are hidden during the mock.
  await expect(page.locator('a[href^="/patterns/"]')).toHaveCount(0);

  // Mark the first problem done with an outcome and some code.
  const first = cards.first();
  await expect(first.getByRole("link", { name: "Open on LeetCode" })).toHaveAttribute("target", "_blank");
  await first.getByRole("button", { name: "Done" }).click();
  await first.getByRole("button", { name: "Solved with hints" }).click();
  const editor = first.locator(".monaco-editor");
  await expect(editor).toBeVisible({ timeout: 30_000 });
  await editor.click();
  await page.keyboard.insertText("x = 1");
  await first.getByRole("button", { name: "Save problem" }).click();
  await expect(first.getByRole("button", { name: "Edit" })).toBeVisible();

  // Finish (second problem counts as failed).
  await page.getByRole("button", { name: "Finish mock" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Finish mock" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "Mock debrief" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("mock-score")).toHaveText("1/2");
  const debrief = page.getByTestId("debrief-problem");
  await expect(debrief).toHaveCount(2);
  const firstDebrief = debrief.first();
  // Patterns are revealed (some problems may not be tagged with one).
  await expect(page.getByTestId("revealed-patterns").locator('a[href^="/patterns/"]').first()).toBeVisible();

  // Save a guess + key insight.
  const insight = `e2e insight ${Date.now()}`;
  await firstDebrief.getByRole("combobox", { name: "Which pattern did you think it was?" }).click();
  await page.getByRole("option").first().click();
  await firstDebrief.getByLabel("Key insight").fill(insight);
  await firstDebrief.getByRole("button", { name: "Save debrief" }).click();
  await expect(firstDebrief.getByTestId("guess-result")).toBeVisible();

  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("debrief-problem").first().getByLabel("Key insight")).toHaveValue(insight);

  // History lists this mock.
  await page.goto("/mock");
  const historyRow = page.getByTestId("mock-history").locator(`a[href="/mock/${mockId}"]`);
  await expect(historyRow).toBeVisible();
  await expect(historyRow).toContainText("1/2");
});
