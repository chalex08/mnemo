import type { Page } from "@playwright/test";

/**
 * Collects the ids of study sessions the page starts, by reading startStudySession's server-action
 * responses (`{ id, startedAt }`). Lets a spec delete exactly the sessions it created: other specs
 * start sessions of the same kind for the same test account in parallel, so "every session since
 * the test began" would delete theirs too.
 *
 *   const sessions = captureStudySessions(page);   // or pass an array that outlives the test
 *   // ... drive the UI ...
 *   await deleteStudySessionsById(userId, sessions);
 */
export function captureStudySessions(page: Page, ids: string[] = []): string[] {
  page.on("response", async (response) => {
    const request = response.request();
    if (request.method() !== "POST" || !request.headers()["next-action"]) return;
    try {
      const body = await response.text();
      for (const m of body.matchAll(/"id":"([0-9a-f-]{36})","startedAt":/g)) {
        if (!ids.includes(m[1])) ids.push(m[1]);
      }
    } catch {
      // Navigation can discard a response body; nothing to collect then.
    }
  });
  return ids;
}
