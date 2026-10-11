import { expect, test, type Page } from "@playwright/test";
import { loginAs } from "../../tests/helpers/auth";
import { socialDb, type TempMember } from "./db";

/**
 * /friends as test_member. Every test works with its own throwaway member (created and removed
 * here), so parallel runs and other sessions sharing the database don't interfere. Never touches
 * the test/demo users' own friendships.
 */

let db: ReturnType<typeof socialDb>;
let temp: TempMember;
let memberId: string;

test.beforeEach(async () => {
  db = socialDb();
  memberId = await db.userId("test_member");
  temp = await db.createTempMember("friendme");
});

test.afterEach(async () => {
  await db.cleanup();
});

/** Clicks a tab (retrying until the page is hydrated) and waits for it to be selected. */
async function openTab(page: Page, name: RegExp) {
  const tab = page.getByRole("tab", { name });
  await expect(async () => {
    await tab.click();
    await expect(tab).toHaveAttribute("aria-selected", "true", { timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
}

function rowFor(page: Page, text: string) {
  return page.getByRole("listitem").filter({ hasText: text });
}

/** Rows between the temp user and test_member (either direction). */
async function friendshipCount() {
  const [{ count }] = await db.sql<{ count: number }[]>`
    select count(*)::int as count from friendships
    where (requester_id = ${temp.userId} and addressee_id = ${memberId})
       or (requester_id = ${memberId} and addressee_id = ${temp.userId})`;
  return count;
}

test("find a member, send a request, then cancel it from Sent", async ({ page }) => {
  await loginAs(page, "member");
  await page.goto("/friends");
  await expect(page.getByRole("heading", { level: 1, name: "Friends" })).toBeVisible();

  await openTab(page, /^Find/);
  await page.getByRole("searchbox", { name: "Search members" }).fill(temp.username.toUpperCase());
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page).toHaveURL(/[?&]tab=find/);
  await expect(page).toHaveURL(/[?&]q=/);

  const found = rowFor(page, temp.displayName);
  await expect(found).toHaveCount(1);
  await found.getByRole("button", { name: /add friend/i }).click();
  await expect(found.getByRole("button", { name: /requested/i })).toBeVisible();
  await expect.poll(() => friendshipCount()).toBe(1);

  await openTab(page, /^Sent/);
  const sent = rowFor(page, temp.displayName);
  await expect(sent).toBeVisible();
  await sent.getByRole("button", { name: /cancel request/i }).click();
  await expect(rowFor(page, temp.displayName)).toHaveCount(0);
  await expect.poll(() => friendshipCount()).toBe(0);
});

test("accept an incoming request, then unfriend", async ({ page }) => {
  await db.sql`
    insert into friendships (requester_id, addressee_id, status)
    values (${temp.userId}, ${memberId}, 'pending')`;

  await loginAs(page, "member");
  await page.goto("/friends?tab=requests");
  await expect(page.getByRole("tab", { name: /^Requests/ })).toHaveAttribute("aria-selected", "true");

  const request = rowFor(page, temp.displayName);
  await expect(request).toBeVisible();
  await request.getByRole("button", { name: /accept/i }).click();
  await expect(rowFor(page, temp.displayName)).toHaveCount(0);

  await openTab(page, /^Friends/);
  const friend = rowFor(page, temp.displayName);
  await expect(friend).toBeVisible();
  await expect(friend).toContainText(/friends since/i);

  await friend.getByRole("button", { name: /friends/i }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText(temp.displayName);
  await dialog.getByRole("button", { name: /unfriend/i }).click();
  await expect(rowFor(page, temp.displayName)).toHaveCount(0);
  await expect.poll(() => friendshipCount()).toBe(0);
});

test("friends tab lists the seeded friend test_admin", async ({ page }) => {
  await loginAs(page, "member");
  await page.goto("/friends?tab=friends");
  const admin = rowFor(page, "@test_admin");
  await expect(admin).toBeVisible();
  await expect(admin.getByRole("link")).toHaveAttribute("href", "/u/test_admin");
  await expect(admin.getByRole("button", { name: /friends/i })).toBeVisible();
});
