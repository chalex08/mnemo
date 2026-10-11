import { expect, test } from "@playwright/test";
import { loginAs } from "../../tests/helpers/auth";
import { socialDb } from "./db";

/**
 * /feed: friend activity cards, reactions with who-reacted, and "Load more".
 * Each worker creates its own uniquely-numbered events for test_admin (a seeded friend of test_member),
 * so parallel projects/sessions never touch the same rows. Everything is removed in afterAll.
 */

let db: ReturnType<typeof socialDb>;
let adminId: string;

test.beforeAll(async () => {
  db = socialDb();
  adminId = await db.userId("test_admin");
});

test.afterAll(async () => {
  await db?.cleanup();
});

function uniqueDays() {
  return 4000 + Math.floor(Math.random() * 1_000_000);
}

test("member reacts to a friend's event and sees who reacted", async ({ page, isMobile }) => {
  const days = uniqueDays();
  const eventId = await db.insertEvent(adminId, "streak_milestone", { days });

  await loginAs(page, "member");
  await page.goto("/feed");
  await expect(page.getByRole("heading", { level: 1, name: "Feed" })).toBeVisible();

  const card = page.locator(`article[data-event-id="${eventId}"]`);
  await expect(card).toContainText(`hit a ${days}-day streak`);
  await expect(card).toContainText("Test Admin");

  const fire = card.locator('button[data-emoji="🔥"]');
  await expect(fire).toHaveAttribute("aria-pressed", "false");
  await fire.click();
  await expect(fire).toHaveAttribute("aria-pressed", "true");
  await expect(fire).toHaveAttribute("aria-label", "🔥 1 reaction — Test Member");
  await expect(fire).toContainText("1");

  if (isMobile) {
    await expect(card.getByTestId("reactors-inline")).toContainText("Test Member");
  } else {
    await fire.hover();
    await expect(page.getByRole("tooltip")).toContainText("Test Member");
  }

  // Persisted: survives a reload.
  await page.reload();
  await expect(fire).toHaveAttribute("aria-pressed", "true");
  await expect(fire).toHaveAttribute("aria-label", /Test Member/);

  await fire.click();
  await expect(fire).toHaveAttribute("aria-pressed", "false");
  await expect(fire).toHaveAttribute("aria-label", "🔥 0 reactions");
  await expect(card.getByTestId("reactors-inline")).toHaveCount(0);
});

test("Load more appends older events", async ({ page }) => {
  const base = uniqueDays();
  const total = 25;
  // Newest first: event i is i seconds old, so ordering (and the cursor) is deterministic.
  const rows = await db.sql<{ id: string }[]>`
    insert into activity_events (user_id, type, payload, created_at)
    select ${adminId}, 'streak_milestone', jsonb_build_object('days', ${base}::int + g), now() - make_interval(secs => g)
    from generate_series(0, ${total - 1}) as g
    returning id`;
  const ids = rows.map((r) => r.id);
  db.trackEvents(ids);

  await loginAs(page, "member");
  await page.goto("/feed");

  const mine = page.locator(ids.map((id) => `article[data-event-id="${id}"]`).join(", "));
  await expect(mine.first()).toBeVisible();
  // First page holds at most 20 cards in total.
  await expect(page.locator("article[data-event-id]")).toHaveCount(20);
  expect(await mine.count()).toBeLessThanOrEqual(20);

  const loadMore = page.getByRole("button", { name: "Load more" });
  // Other sessions may add newer events concurrently; keep paging until all of ours are shown.
  for (let i = 0; i < 5 && (await mine.count()) < total; i++) {
    await expect(loadMore).toBeVisible();
    const before = await page.locator("article[data-event-id]").count();
    await loadMore.click();
    await expect.poll(() => page.locator("article[data-event-id]").count()).toBeGreaterThan(before);
  }
  await expect(mine).toHaveCount(total);
  await expect(page.locator(`article[data-event-id="${ids[total - 1]}"]`)).toContainText(
    `hit a ${base + total - 1}-day streak`,
  );
});
