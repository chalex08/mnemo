import type { Page } from "@playwright/test";

/**
 * Collects the ids of study sessions the page starts, by reading startStudySession's server-action
 * responses (`{ id, startedAt }`). Lets a spec delete exactly the sessions it created: other specs
 * start sessions of the same kind for the same test account in parallel, so "every session since
 * the test began" would delete theirs too.
 *
 * Server-action POSTs are fetched through page.route, so the body is read even when the browser
 * aborts its side of the request (router.refresh() often does, in dev).
 *
 *   const sessions = captureStudySessions(page);   // or pass an array that outlives the test
 *   // ... drive the UI ...
 *   await deleteStudySessionsById(userId, sessions);
 */
export function captureStudySessions(page: Page, ids: string[] = []): string[] {
  void page.route("**/*", async (route) => {
    const request = route.request();
    if (request.method() !== "POST" || !request.headers()["next-action"]) return route.fallback();
    const response = await route.fetch().catch(() => null);
    if (!response) return route.abort().catch(() => {});
    try {
      const body = await response.text();
      for (const m of body.matchAll(/"id":"([0-9a-f-]{36})","startedAt":/g)) {
        if (!ids.includes(m[1])) ids.push(m[1]);
      }
    } catch {
      // No body to read; nothing to collect.
    }
    await route.fulfill({ response }).catch(() => {});
  });
  return ids;
}
