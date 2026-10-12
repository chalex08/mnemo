import { expect, test, type Page } from "@playwright/test";
import { createSql } from "../src/db/client";
import { createTempMember, deleteTempAuthUser } from "./helpers/temp-user";

/**
 * Language pass: one full flow per language with the GLOBAL toggle (no ?language= anywhere).
 * Switch the global language, then the pattern page, a template drill and a problem attempt all
 * follow it, and the review items land in that language only — C++ and Python 3 are scheduled
 * independently. Each run uses its own temporary member (so changing the global language can't
 * affect other specs), which is deleted afterwards with all its data. Desktop only.
 */
test.skip(({ isMobile }) => isMobile, "the global switcher flow is the same on mobile; one project is enough");

const PATTERN = "two-pointers";
const PROBLEM = "valid-palindrome";
const LABEL = { cpp: "C++", python: "Python 3" } as const;

async function setGlobalLanguage(page: Page, language: "cpp" | "python") {
  const toggle = page.getByRole("group", { name: "Preferred language" }).first();
  await toggle.getByRole("button", { name: LABEL[language], exact: true }).click();
  await expect(toggle.getByRole("button", { name: LABEL[language], exact: true })).toHaveAttribute("aria-pressed", "true");
}

for (const language of ["cpp", "python"] as const) {
  const other = language === "cpp" ? "python" : "cpp";

  test(`full flow in ${LABEL[language]} follows the global language`, async ({ page }) => {
    test.setTimeout(150_000);
    const db = createSql(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
    // Start in the other language so the switch is real.
    const member = await createTempMember(db, { fullName: "Language Tester", preferredLanguage: other });
    try {
      const res = await page.request.post("/auth/password", { data: { email: member.email, password: member.password } });
      expect(await res.json()).toMatchObject({ ok: true, redirectTo: "/today" });
      await page.goto("/today");

      // 1. Switch the global language; it is persisted.
      await setGlobalLanguage(page, language);
      await expect
        .poll(async () => (await db`select preferred_language from user_settings where user_id = ${member.id}`)[0]?.preferred_language)
        .toBe(language);

      // 2. Pattern page: the template and pitfalls default to that language.
      await page.goto(`/patterns/${PATTERN}`);
      await expect(page.getByTestId("language-pitfalls-heading")).toHaveText(`${LABEL[language]} pitfalls`);

      // 3. Drill without ?language=: drills that language, and only that template card is scheduled.
      await page.goto(`/drills?pattern=${PATTERN}`);
      const session = page.getByTestId("drill-session").filter({ visible: true });
      await expect(session).toBeVisible();
      const editor = session.locator(".monaco-editor").first();
      await expect(editor).toBeVisible({ timeout: 30_000 });
      await editor.click();
      await page.keyboard.insertText(language === "cpp" ? "int lo = 0;" : "lo = 0");
      await page.getByRole("button", { name: /submit & compare/i }).click();
      await page.getByRole("button", { name: /minor slip/i }).click();
      await expect(page.getByTestId("drill-saved")).toBeVisible();

      // 4. Problem without ?language=: the attempt starts in that language.
      await page.goto(`/problems/${PROBLEM}`);
      const item = page.getByRole("group", { name: "Language", exact: true });
      await expect(item.getByRole("button", { name: LABEL[language], exact: true })).toHaveAttribute("aria-pressed", "true");
      await page.getByRole("button", { name: "Start attempt" }).click();
      const flow = page.getByTestId("attempt-in-progress");
      await flow.getByRole("button", { name: "I'm done" }).click();
      await flow.getByRole("button", { name: /^Solved clean/ }).click();
      const code = flow.locator(".monaco-editor").first().locator(".view-lines");
      await expect(code).toBeVisible({ timeout: 30_000 });
      await code.click();
      await page.keyboard.insertText(language === "cpp" ? "return true;" : "return True");
      await flow.getByLabel("Key insight").fill("two pointers from both ends");
      await flow.getByRole("button", { name: "Save attempt" }).click();
      await expect(page.getByTestId("attempt-results")).toBeVisible({ timeout: 30_000 });

      // 5. Everything was recorded in that language only.
      const items = await db`
        select item_type, language from review_items
        where user_id = ${member.id} and item_type in ('template', 'problem')`;
      expect(items.map((r) => [r.item_type, r.language]).sort()).toEqual([
        ["problem", language],
        ["template", language],
      ]);
      const [attempt] = await db`select language, outcome from attempts where user_id = ${member.id}`;
      expect(attempt).toMatchObject({ language, outcome: "solved_clean" });
      const [drill] = await db`select language from template_drills where user_id = ${member.id}`;
      expect(drill.language).toBe(language);
      expect((await db`select 1 from review_items where user_id = ${member.id} and language = ${other}`).length).toBe(0);
    } finally {
      await deleteTempAuthUser(db, member.id); // profile, settings, attempts, reviews… cascade
      await db.end();
    }
  });
}
