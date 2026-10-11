import { expect, test } from "@playwright/test";
import { loginAs } from "../tests/helpers/auth";
import { closeTestDb, profileId, testDb } from "./helpers/practice-db";

/**
 * Recognition sprint happy path as test_member. Both projects (chromium + mobile) run this in
 * parallel on the same account, so cleanup is scoped to the exact ids this test created
 * (attempt ids and the study session id are exposed as data attributes on the reveal/results).
 */

let created: { userId: string; since: Date; attemptIds: string[]; sessionId: string | null } | null = null;

test.afterEach(async () => {
  if (!created) return;
  const { userId, since, attemptIds, sessionId } = created;
  created = null;
  const sql = testDb();
  if (attemptIds.length > 0) {
    const items = await sql`
      select distinct item_id from recognition_attempts where user_id = ${userId} and id = any(${attemptIds}::uuid[])`;
    const itemIds = items.map((r) => r.item_id as string);
    await sql`
      delete from activity_events
      where user_id = ${userId} and type = 'sprint_completed' and payload->>'firstAttemptId' = any(${attemptIds}::text[])`;
    await sql`delete from recognition_attempts where user_id = ${userId} and id = any(${attemptIds}::uuid[])`;
    if (itemIds.length > 0) {
      // Review cards this test created (logs cascade). Pre-existing cards are left alone.
      await sql`
        delete from review_items
        where user_id = ${userId} and item_type = 'recognition' and ref_id = any(${itemIds}::uuid[])
          and created_at >= ${new Date(since.getTime() - 60_000)}`;
    }
  }
  if (sessionId) {
    await sql`delete from study_sessions where user_id = ${userId} and kind = 'sprint' and id = ${sessionId}`;
  }
});

test.afterAll(async () => {
  await closeTestDb();
});

test("member runs a recognition sprint and sees results + confusion map", async ({ page }) => {
  test.setTimeout(120_000);
  const userId = await profileId("test_member");
  created = { userId, since: new Date(), attemptIds: [], sessionId: null };

  await loginAs(page, "member");
  await page.goto("/sprints");
  await expect(page.getByRole("heading", { level: 1, name: "Sprints" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Best sprint scores among friends" })).toBeVisible();

  await page.getByRole("radio", { name: "10 items" }).click();
  await page.getByRole("radio", { name: "All patterns" }).click();
  await page.getByRole("radio", { name: "90s" }).click();
  await page.getByRole("button", { name: "Start sprint" }).click();

  const progress = page.getByText(/^Item \d+ of \d+/);
  await expect(progress).toBeVisible();
  const total = Number((await progress.innerText()).match(/of (\d+)/)?.[1]);
  expect(total).toBeGreaterThan(0);
  expect(total).toBeLessThanOrEqual(10);

  for (let i = 0; i < total; i++) {
    const item = page.getByTestId("sprint-item");
    await expect(item.getByRole("timer")).toBeVisible();
    await item.getByRole("listbox", { name: "Pattern" }).getByRole("option").first().click();
    await item.getByRole("radio", { name: "O(n)", exact: true }).click();
    await item.getByRole("button", { name: "Submit" }).click();

    const reveal = page.getByTestId("sprint-reveal");
    await expect(reveal).toBeVisible();
    const attemptId = await reveal.getAttribute("data-attempt-id");
    expect(attemptId).toBeTruthy();
    created.attemptIds.push(attemptId!);

    // Scoped + exact: the Next.js dev-tools button also matches "Next".
    await item.getByRole("button", { name: i === total - 1 ? "See results" : "Next", exact: true }).click();
  }

  const results = page.getByTestId("sprint-results");
  await expect(results.getByRole("heading", { name: "Sprint complete" })).toBeVisible();
  await expect(results.getByTestId("sprint-score")).toHaveText(new RegExp(`^\\d+/${total}$`));
  await expect(results.getByRole("heading", { name: "Your confusion map" })).toBeVisible();
  await expect(results.getByRole("heading", { name: "By pattern (this sprint)" })).toBeVisible();
  created.sessionId = await results.getAttribute("data-study-session-id");

  // Exactly one feed event was posted for this sprint, scored server-side.
  const events = await testDb()`
    select payload from activity_events
    where user_id = ${userId} and type = 'sprint_completed' and payload->>'firstAttemptId' = ${created.attemptIds[0]}`;
  expect(events).toHaveLength(1);
  expect(events[0].payload).toMatchObject({ kind: "recognition", total });

  // The stats page renders the history-wide view.
  await page.getByRole("link", { name: "All my sprint stats" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Sprint stats" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Confusion map" })).toBeVisible();
});
