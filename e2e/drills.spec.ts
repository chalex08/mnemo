import { expect, test, type Page } from "@playwright/test";
import { loginAs } from "../tests/helpers/auth";
import { captureStudySessions } from "./helpers/study-sessions";
import { cleanupDrillData, patternIdFor, snapshotTemplateItem, testDb, userIdFor } from "./patterns-drills.helpers";

/**
 * Template drill flow as test_member. Each Playwright project drills a different language, and
 * this spec uses a different pattern from patterns.spec.ts, so parallel runs never touch the same
 * review item. Rated "Minor slip" so no feed event is posted.
 */
const SLUG = "two-pointers";

test("drill a template from memory, compare, rate and see it in the pattern history", async ({ page }, testInfo) => {
  const language = testInfo.project.name === "mobile" ? "python" : "cpp";
  const sql = testDb();
  const since = new Date(Date.now() - 5_000);
  const userId = await userIdFor(sql, "test_member");
  const patternId = await patternIdFor(sql, SLUG);
  const before = await snapshotTemplateItem(sql, userId, patternId, language);
  const sessionIds = captureStudySessions(page);

  try {
    await loginAs(page, "member");
    await page.goto(`/drills?pattern=${SLUG}&language=${language}&from=today`);

    const session = page.getByTestId("drill-session").filter({ visible: true });
    await expect(session).toBeVisible();
    await expect(session.getByRole("heading", { name: /two pointers/i })).toBeVisible();
    await expect(page.getByTestId("stopwatch")).toBeVisible();

    // Type into the (blank) Monaco editor.
    const editor = session.locator(".monaco-editor").first();
    await expect(editor).toBeVisible({ timeout: 30_000 });
    await editor.click();
    await page.keyboard.insertText(language === "cpp" ? "int lo = 0;" : "lo = 0");

    await page.getByRole("button", { name: /submit & compare/i }).click();
    await expect(page.getByTestId("similarity")).toContainText("%");
    await page.getByRole("switch", { name: /hide comments in reference/i }).click();

    await page.getByRole("button", { name: /minor slip/i }).click();
    await expect(page.getByTestId("drill-saved")).toBeVisible();
    await expect(page.getByRole("link", { name: /back to today/i })).toBeVisible();

    const [drill] = await sql<{ rating: string; code: string }[]>`
      select rating, code from template_drills
      where user_id = ${userId} and pattern_id = ${patternId} and language = ${language} and created_at >= ${since}`;
    expect(drill.rating).toBe("minor_slip");

    await page.goto(`/patterns/${SLUG}?hl=${language}`);
    const history = page.getByTestId("drill-history");
    await expect(history.getByTestId("drill-history-row").first()).toContainText("Minor slip");
  } finally {
    await page.waitForLoadState("networkidle").catch(() => {});
    await cleanupDrillData(sql, { userId, patternId, language, since, before, sessionIds });
    await sql.end();
  }
});

test("drill picker offers patterns, translate mode and the due queue", async ({ page }) => {
  // Starting a drill opens a study session even though it's cancelled: delete exactly those.
  const sessionIds = captureStudySessions(page);
  try {
    await pickerFlow(page);
  } finally {
    // Let in-flight startStudySession calls (React StrictMode starts two in dev) finish first.
    await page.waitForLoadState("networkidle").catch(() => {});
    const sql = testDb();
    try {
      const userId = await userIdFor(sql, "test_member");
      if (sessionIds.length) await sql`delete from study_sessions where user_id = ${userId} and id in ${sql(sessionIds)}`;
    } finally {
      await sql.end();
    }
  }
});

async function pickerFlow(page: Page) {
  await loginAs(page, "member");
  await page.goto("/drills");
  await expect(page.getByRole("heading", { level: 1, name: /template drills/i })).toBeVisible();
  await expect(page.getByRole("button", { name: /start drill/i })).toBeEnabled();
  await page.getByRole("switch", { name: /translate drill/i }).click();
  await page.getByRole("button", { name: /start drill/i }).click();
  // Translate mode shows the source template next to the blank editor.
  await expect(page.getByText(/translate (c\+\+|python) → (c\+\+|python)/i)).toBeVisible();
  await page.getByRole("button", { name: /cancel/i }).click();

  await page.getByRole("tab", { name: /what's due/i }).click();
  await expect(page.getByRole("switch", { name: /include both languages/i })).toBeVisible();
}
