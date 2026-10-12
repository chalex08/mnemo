import { expect, test } from "@playwright/test";
import { loginAs } from "../../tests/helpers/auth";
import { captureStudySessions } from "../helpers/study-sessions";
import { socialDb, uniqueTag } from "./db";

/**
 * Challenge round trip between the seeded friends test_admin and test_member:
 * send (admin) → accept (member) → the member solves it through the real problem page (which
 * completes the challenge) → both see the result.
 * Owns a throwaway problem, so parallel runs (desktop + mobile) never collide.
 */

const db = socialDb();

test.afterAll(async () => {
  await db.cleanup();
});

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

test("challenge a friend, accept, solve and compare", async ({ browser }) => {
  test.slow();
  const problem = await db.createTempProblem("e2e-challenge");
  const message = `Beat me ${uniqueTag("msg")}`;
  const [adminId, memberId] = await Promise.all([db.userId("test_admin"), db.userId("test_member")]);

  const adminContext = await browser.newContext();
  const memberContext = await browser.newContext();
  try {
    const admin = await adminContext.newPage();
    const member = await memberContext.newPage();
    captureStudySessions(member, db.sessionIds);
    await Promise.all([loginAs(admin, "admin"), loginAs(member, "member")]);

    // --- Admin sends the challenge from /challenges.
    await admin.goto("/challenges");
    await admin.getByRole("button", { name: "New challenge" }).click();
    const dialog = admin.getByRole("dialog", { name: "New challenge" });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel("Problem", { exact: true }).fill(problem.title);
    await dialog.getByRole("button", { name: new RegExp(escapeRegExp(problem.title)) }).click();
    await expect(dialog.getByRole("button", { name: "Change problem" })).toBeVisible();

    await dialog.locator("label").filter({ hasText: "Test Member" }).click();
    await expect(dialog.getByRole("radio", { name: "Test Member" })).toBeChecked();
    await dialog.getByRole("button", { name: "Python 3", exact: true }).click();
    await expect(dialog.getByRole("button", { name: "Python 3", exact: true })).toHaveAttribute("aria-pressed", "true");
    await dialog.getByLabel("Message (optional)").fill(message);
    await dialog.getByRole("button", { name: "Send challenge" }).click();
    await expect(admin.getByText("Challenge sent to Test Member")).toBeVisible();
    await expect(dialog).toBeHidden();

    // --- Member sees it in Incoming and accepts.
    await member.goto("/challenges");
    const incoming = member.getByRole("listitem").filter({ hasText: message });
    await expect(incoming).toBeVisible();
    await expect(incoming).toContainText(problem.title);
    await expect(incoming).toContainText("Python 3");
    await incoming.getByRole("button", { name: "Accept" }).click();
    const solve = incoming.getByRole("link", { name: /Solve it/ });
    await expect(solve).toBeVisible();
    await expect(solve).toHaveAttribute(
      "href",
      new RegExp(`/problems/${escapeRegExp(problem.slug)}\\?language=python&challenge=[0-9a-f-]{36}`),
    );

    // --- The admin's own attempt (for the comparison) is recorded directly.
    await db.insertAttempt({ userId: adminId, problemId: problem.id, language: "python", outcome: "solved_hints", durationSeconds: 900 });

    // --- The member solves through the real problem page, opened from the card: banner, Python 3 preselected.
    await solve.click();
    await member.waitForURL(/\/problems\/.+challenge=/);
    await expect(member.locator("#main").getByTestId("challenge-banner")).toContainText(/Accepted/);
    const item = member.getByRole("group", { name: "Language", exact: true });
    await expect(item.getByRole("button", { name: "Python 3", exact: true })).toHaveAttribute("aria-pressed", "true");
    await member.getByRole("button", { name: "Start attempt" }).click();
    const flow = member.getByTestId("attempt-in-progress");
    await flow.getByRole("button", { name: "I'm done" }).click();
    await flow.getByRole("button", { name: /^Solved clean/ }).click();
    const code = flow.locator(".monaco-editor").first().locator(".view-lines");
    await expect(code).toBeVisible({ timeout: 30_000 });
    await code.click();
    await member.keyboard.insertText("return 42");
    await flow.getByLabel("Key insight").fill("challenge accepted");
    await flow.getByRole("button", { name: "Save attempt" }).click();
    await expect(member.getByTestId("attempt-results")).toBeVisible({ timeout: 30_000 });
    await expect.poll(() => db.challengeStatus(problem.id, memberId)).toBe("completed");

    // --- Both see it as completed.
    await member.goto("/challenges?tab=completed");
    const completed = member.getByRole("listitem").filter({ hasText: message });
    await expect(completed).toBeVisible();
    await expect(completed).toContainText("Solved clean");
    await expect(completed).toContainText("Solved with hints");
    await expect(completed).toContainText("15:00");
    await expect(completed).toContainText("Test Member");
    await expect(completed).toContainText("Test Admin");

    // --- Admin's Sent tab shows it as completed.
    await admin.goto("/challenges?tab=sent");
    const sent = admin.getByRole("listitem").filter({ hasText: message });
    await expect(sent).toBeVisible();
    await expect(sent).toContainText("Completed");
  } finally {
    await adminContext.close();
    await memberContext.close();
  }
});
