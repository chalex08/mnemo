import { expect, test, type Locator, type Page } from "@playwright/test";
import { loginAs } from "../tests/helpers/auth";
import {
  cleanupProblem,
  connect,
  createThrowawayProblem,
  getProfile,
  insertSolvedAttempt,
  sharesSolutions,
  type Sql,
  type ThrowawayProblem,
} from "./problems-db";

/**
 * /problems/[slug] attempt flow against a throwaway problem (created and removed via the DB).
 * test_member and test_admin are accepted friends (db:seed:demo).
 */
test.describe.configure({ mode: "serial" });

let sql: Sql;
let problem: ThrowawayProblem;
let admin: { userId: string; displayName: string };
let member: { userId: string; displayName: string };
let adminShares = true;
const ADMIN_CODE = "int answer = 42;";
const ADMIN_INSIGHT = `admin insight ${Date.now()}`;
const startedAt = new Date(Date.now() - 60_000);
const sessionIds = new Set<string>();
let saves = 0;

test.beforeAll(async () => {
  sql = connect();
  problem = await createThrowawayProblem(sql);
  admin = await getProfile(sql, "test_admin");
  member = await getProfile(sql, "test_member");
  adminShares = await sharesSolutions(sql, admin.userId);
  await insertSolvedAttempt(sql, {
    userId: admin.userId,
    problemId: problem.id,
    language: "cpp",
    code: ADMIN_CODE,
    keyInsight: ADMIN_INSIGHT,
  });
});

test.afterAll(async () => {
  if (!sql) return;
  try {
    if (problem) {
      await cleanupProblem(sql, problem.id, {
        sessionIds: [...sessionIds],
        fallbackSessions:
          sessionIds.size < saves ? { userIds: [admin.userId, member.userId], since: startedAt } : undefined,
      });
    }
  } finally {
    await sql.end();
  }
});

/** Records study-session ids sent with saveAttemptAction so afterAll can delete exactly those. */
function captureSessionIds(page: Page) {
  page.on("request", (req) => {
    if (req.method() !== "POST") return;
    const body = req.postData() ?? "";
    for (const m of body.matchAll(/studySessionId\\?"\s*:\s*\\?"([0-9a-f-]{36})/g)) sessionIds.add(m[1]);
  });
}

function itemLanguage(page: Page, name: "C++" | "Python") {
  // The per-item switcher (the global one in the shell is labelled "Preferred language").
  return page.getByRole("group", { name: "Language", exact: true }).getByRole("button", { name, exact: true });
}

async function typeInEditor(editor: Locator, page: Page, text: string) {
  await expect(editor.locator(".view-lines")).toBeVisible({ timeout: 30_000 });
  await editor.locator(".view-lines").click();
  // insertText, not type(): Monaco can drop keystrokes typed quickly under load.
  await page.keyboard.insertText(text);
}

test("member: read solution → recall → save, then friends' solutions unlock", async ({ browser }) => {
  test.setTimeout(150_000);
  const context = await browser.newContext();
  const page = await context.newPage();
  captureSessionIds(page);
  await loginAs(page, "member");
  await page.goto(`/problems/${problem.slug}`);

  await expect(page.getByRole("heading", { level: 1, name: problem.title })).toBeVisible();
  const leetcode = page.getByRole("link", { name: "Open on LeetCode" });
  await expect(leetcode).toHaveAttribute("href", problem.url);
  await expect(leetcode).toHaveAttribute("target", "_blank");
  await expect(page.getByTestId("friends-locked")).toBeVisible();
  await expect(page.getByText(ADMIN_INSIGHT)).toHaveCount(0);

  // Hide patterns toggle (localStorage only).
  await expect(page.getByRole("link", { name: problem.patternName })).toBeVisible();
  await page.getByRole("switch", { name: "Hide patterns" }).click();
  await expect(page.getByTestId("patterns-hidden")).toBeVisible();
  await page.getByRole("switch", { name: "Hide patterns" }).click();

  await itemLanguage(page, "Python").click();
  await page.getByRole("button", { name: "Start attempt" }).click();
  const flow = page.getByTestId("attempt-in-progress");
  await expect(flow).toBeVisible();
  await expect(flow.getByRole("timer")).toBeVisible();
  // No peeking while in progress.
  await expect(page.getByRole("heading", { name: "My attempts" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Friends' solutions" })).toHaveCount(0);

  await flow.getByRole("button", { name: "I'm done" }).click();
  await flow.getByRole("button", { name: /^Read solution/ }).click();

  const editor = flow.locator(".monaco-editor").first();
  await typeInEditor(editor, page, "x = 1");
  await expect(editor.locator(".view-lines")).toContainText("x = 1");
  const insight = `member insight ${Date.now()}`;
  await flow.getByLabel("Key insight").fill(insight);
  await flow.getByRole("button", { name: "Continue to recall" }).click();

  await expect(flow.getByText("Recall now")).toBeVisible();
  const recall = flow.locator(".monaco-editor").first();
  await expect(recall.locator(".view-lines")).toBeVisible({ timeout: 30_000 });
  await expect(recall.locator(".view-lines")).not.toContainText("x = 1");
  await expect(flow.getByRole("button", { name: "Finish recall" })).toBeDisabled();
  await typeInEditor(recall, page, "y = 2");
  await flow.getByRole("button", { name: "Finish recall" }).click();

  await expect(flow.getByText("Reference (left) vs your recall (right).")).toBeVisible();
  saves += 1;
  await flow.getByRole("button", { name: "Save attempt" }).click();

  const results = page.getByTestId("attempt-results");
  await expect(results.getByRole("heading", { name: "Past key insights" })).toBeVisible({ timeout: 30_000 });
  await expect(results.getByText("This was your first key insight for this problem.")).toBeVisible();
  await expect(results.getByTestId("side-by-side")).toHaveCount(0);

  // Friends panel is now unlocked (re-rendered by the action's revalidation).
  await expect(page.getByTestId("friends-locked")).toHaveCount(0);
  if (adminShares) {
    const row = page.getByTestId("friend-solution").filter({ hasText: ADMIN_INSIGHT });
    await expect(row).toBeVisible();
    await expect(row.getByRole("link", { name: admin.displayName })).toBeVisible();
    await row.getByRole("button", { name: "View code" }).click();
    const dialog = page.getByRole("dialog");
    const code = dialog.locator(".monaco-editor .view-lines");
    await expect(code).toContainText(ADMIN_CODE, { timeout: 30_000 });
    await code.click();
    await page.keyboard.type("zzz");
    await expect(code).not.toContainText("zzz");
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  }

  await results.getByRole("button", { name: "Done" }).click();
  // Insights aren't in the page payload; they load when the row is expanded.
  const history = page.getByTestId("attempt-row").first();
  await expect(history.getByText("Read solution")).toBeVisible();
  await expect(history.getByText("Python")).toBeVisible();
  await expect(history.getByText(insight)).toHaveCount(0);
  await history.getByRole("button", { name: "Show insight & code" }).click();
  await expect(history.getByText(insight)).toBeVisible({ timeout: 15_000 });
  await context.close();
});

test("admin: solve in the other language shows past insights and both solutions side by side", async ({ browser }) => {
  test.setTimeout(150_000);
  const context = await browser.newContext();
  const page = await context.newPage();
  captureSessionIds(page);
  await loginAs(page, "admin");
  await page.goto(`/problems/${problem.slug}`);

  await expect(page.getByRole("heading", { level: 1, name: problem.title })).toBeVisible();
  // The DB-inserted C++ solve unlocks the friends panel and offers Python.
  await expect(page.getByTestId("friends-locked")).toHaveCount(0);
  await page.getByRole("button", { name: "Solve in Python" }).click();

  const flow = page.getByTestId("attempt-in-progress");
  await flow.getByRole("button", { name: "I'm done" }).click();
  await flow.getByRole("button", { name: /^Solved clean/ }).click();
  await typeInEditor(flow.locator(".monaco-editor").first(), page, "answer = 42");
  await flow.getByLabel("Key insight").fill(`admin python ${Date.now()}`);
  saves += 1;
  await flow.getByRole("button", { name: "Save attempt" }).click();

  const results = page.getByTestId("attempt-results");
  await expect(results.getByTestId("past-insights")).toContainText(ADMIN_INSIGHT, { timeout: 30_000 });
  const sideBySide = results.getByTestId("side-by-side");
  await expect(sideBySide).toBeVisible();
  await expect(sideBySide.getByText("C++")).toBeVisible();
  await expect(sideBySide.getByText("Python")).toBeVisible();
  await expect(sideBySide.locator(".monaco-editor").first().locator(".view-lines")).toContainText(ADMIN_CODE, {
    timeout: 30_000,
  });

  await results.getByRole("button", { name: "Done" }).click();
  await expect(page.getByTestId("attempt-row")).toHaveCount(2);
  await expect(page.getByRole("button", { name: /^Solve in/ })).toHaveCount(0);
  await context.close();
});

test("unknown slug shows the not-found page", async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await loginAs(page, "member");
  await page.goto(`/problems/${problem.slug}-missing`);
  await expect(page.getByText("This page doesn't exist")).toBeVisible();
  await context.close();
});
