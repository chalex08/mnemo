import { expect, test } from "@playwright/test";
import { loginAs } from "../../tests/helpers/auth";
import { socialDb, type TempMember } from "./db";

/**
 * /u/[username]. test_member and test_admin are seeded friends; a temp member is a stranger.
 * Data created here is unique and removed in afterAll.
 */
const db = socialDb();
let stranger: TempMember;
let problem: { id: string; slug: string; title: string };
let adminShares = true;

test.beforeAll(async () => {
  stranger = await db.createTempMember("e2e_prof");
  problem = await db.createTempProblem("e2e-profile");
  const adminId = await db.userId("test_admin");
  await db.insertAttempt({ userId: adminId, problemId: problem.id, language: "python", outcome: "solved_clean", durationSeconds: 420 });
  const [row] = await db.sql<{ share: boolean }[]>`select share_solutions_with_friends as share from user_settings where user_id = ${adminId}`;
  adminShares = row?.share ?? true;
});

test.afterAll(async () => {
  await db.cleanup();
});

test("friend's profile shows stats, mastery compare and solved problems", async ({ page }) => {
  await loginAs(page, "member");
  await page.goto("/u/test_admin");
  await expect(page.getByRole("heading", { level: 1, name: "Test Admin" })).toBeVisible();
  await expect(page.getByText("@test_admin")).toBeVisible();
  await expect(page.getByRole("button", { name: "Friends" })).toBeVisible();
  await expect(page.getByText("Current streak")).toBeVisible();
  await expect(page.getByText("Patterns mastered")).toBeVisible();

  // Mastery heatmap with language views and compare overlay.
  await expect(page.getByTestId("mastery-heatmap")).toBeVisible();
  await page.getByRole("tab", { name: "Python 3" }).click();
  await page.getByRole("switch", { name: "Compare with me" }).click();
  await expect(page.getByText(/Test Admin has mastered .* you haven't/)).toBeVisible();
  await expect(page.getByText("Left half: Test Admin")).toBeVisible();

  // Solved problems list links to the problem page.
  const row = page.getByTestId("solved-problems").getByRole("listitem").filter({ hasText: problem.title });
  await expect(row.getByRole("link", { name: problem.title })).toHaveAttribute("href", `/problems/${problem.slug}?language=python`);
  await expect(row.getByText("Clean")).toBeVisible();
  await expect(row.getByText("7:00")).toBeVisible();
  if (adminShares) {
    await row.getByRole("button", { name: /solution/ }).click();
    await expect(page.getByRole("dialog").getByText(/Test Admin's latest solve/)).toBeVisible();
  } else {
    await expect(row.getByRole("button", { name: /solution/ })).toHaveCount(0);
  }
});

test("a stranger's profile shows only the header and an add-friend button", async ({ page }) => {
  await loginAs(page, "member");
  await page.goto(`/u/${stranger.username}`);
  await expect(page.getByRole("heading", { level: 1, name: stranger.displayName })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add friend" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: /Only .* friends can see their progress/ })).toBeVisible();
  await expect(page.getByText("Current streak")).toHaveCount(0);
});

test("own profile has stats but no friend button or compare toggle", async ({ page }) => {
  await loginAs(page, "member");
  await page.goto("/u/test_member");
  await expect(page.getByRole("heading", { level: 1, name: "Test Member" })).toBeVisible();
  await expect(page.getByText("Current streak")).toBeVisible();
  await expect(page.getByRole("button", { name: /Add friend|Friends/ })).toHaveCount(0);
  await expect(page.getByRole("switch", { name: "Compare with me" })).toHaveCount(0);
});

test("unknown username shows not found", async ({ page }) => {
  await loginAs(page, "member");
  await page.goto("/u/no_such_member_xyz");
  await expect(page.getByText("This page doesn't exist")).toBeVisible();
});
