Sprints, flashcards and mock are built, committed in four commits, and pushed to feat/sprints-flashcards-mock (not merged). I couldn't run the production build because the permission classifier blocked npm run build, so please run it before merging.

Checks:
- Pass: typecheck, lint and all 145 unit tests.
- E2E, one at a time (--workers=1): all 10 tests pass on desktop and mobile (2 sprints, 6 flashcards, 2 mock). Run them this way: $env:PORT="3004"; npx playwright test e2e/sprints.spec.ts e2e/flashcards.spec.ts e2e/mock.spec.ts --workers=1.
- E2E in parallel: 8 of 10 fail, because the shared database connection hangs (below), not because of feature bugs.

Known issue: the dev server hangs under parallel load. With about 8 requests at once, every page that touches the database hangs until the server restarts. Another session's dev server on port 3002 hung the same way. While it was stuck, the database showed a transaction left open mid-query, waiting on the app. So the database client and the Supabase connection pooler fall out of sync. The fix belongs in src/db/index.ts, which I don't own, so I filed it as CR-501. The suggested setting (max_pipeline: 1) is a likely fix but unproven: a standalone script with the same load didn't trigger it.

What I built:
- Sprints (/sprints, /sprints/stats): length, scope (all, chosen patterns, or "my weakest") and time per item. Each item has a searchable pattern picker, the fixed complexity list and a countdown.
  - Answers are graded on the server and the correct data structure is shown right away.
  - Results show score, average response time, a per-pattern breakdown and a confusion map across all past sprints.
  - The start page has the friends' best-scores panel.
- Flashcards (/flashcards, /study, /browse, /compare): decks with due and new counts, the global language's syntax deck listed first.
  - Study mode shows due cards first, then new cards up to the daily limit, with a flip animation and 1–4 rating keys.
  - The browser has search and filters; you can add, edit and delete your own private cards.
  - The compare view shows C++ and Python cards side by side.
- Mock (/mock, /mock/[id]): set-up, overall countdown, per-problem stopwatch, and a "Done" step with outcome and code.
  - Patterns stay hidden until the debrief, and opening pattern or drill pages during a mock asks for confirmation.
  - The debrief asks for your pattern guess and key insight; history shows scores over time.
  - Finishing twice doesn't double-record reviews or feed posts.

All three record reviews, study sessions and feed events through the shared libraries, as specified.

Functions other sessions can use (src/features/sprints/stats.ts): getConfusionPairs(userId, { limit? }), getSprintStats(userId) and getFriendsBestSprints(userId). They don't check permissions, so callers must check canViewUserData for another member's data.

Change requests filed in docs/CHANGE_REQUESTS.md:
- CR-501: harden the database client (above).
- CR-502: the sprint_completed event has no score field. Sprints post the score as extra fields (total, average response time) for now and use your preferred language because the type requires one. The request is to add those fields and allow no language.
- CR-503: add review-item helpers to lib/srs. Flashcards reads the review items table directly (read-only) to find new cards, and deleting a custom card leaves its review item behind.
- CR-504: a per-user time zone. The daily new-card limit and history dates use UTC.

Known gaps:
- The compare view only pairs cards whose content keys share a suffix, like syntax-cpp-X with syntax-python-X. The content session needs to follow that naming.
- Content is tiny right now (2 problems, 5 recognition items, 9 flashcards), so sprints and mocks shrink to what's available and say so.
- E2E cleanup leaves behind some review data and flashcard study sessions for the test member, because they can't be told apart from other sessions' test data.
- If a review fails partway through finishing a mock, it isn't retried.
- The per-problem stopwatch resets if you reload the page.

Changes outside my folders:
- Routes are under src/app/(app)/..., which is where the contracts put them.
- I added three e2e specs and a cleanup helper in e2e/, because Playwright only looks there.
- I fixed one test selector myself: "Next" was also matching the Next.js dev-tools button.

Database scare: while debugging, one agent saw test-style inserts into auth.users and profiles reaching the real database. Nothing was lost: all 5 profiles and the friendships are intact, and my tests use the in-memory database. It could be another session's unit tests running against the real database, which is worth a look, because the test reset wipes auth.users.

There's nothing left to integrate. The sprints agent has reported, and all three features are committed and pushed to feat/sprints-flashcards-mock. The branch matches the remote and the working tree is clean; the temporary script deleted itself.

The idle-connection test says idle connections aren't the cause of the dev-server hangs. A pooled connection still answered after sitting idle for 1, 2, 4 and 8 minutes. That leaves concurrent load as the trigger, which is what change request CR-501 in docs/CHANGE_REQUESTS.md describes. Its proposed fix in src/db/index.ts is still a likely fix, not a proven one.

Two things still need you:
- Production build: npm run build was blocked by the permission classifier, so please run it before merging. Stop any dev server on port 3004 first, because they share the .next folder.
- Running the e2e tests: use one worker until CR-501 lands: $env:PORT="3004"; npx playwright test e2e/sprints.spec.ts e2e/flashcards.spec.ts e2e/mock.spec.ts --workers=1. Run that way, all 10 pass on desktop and mobile. In parallel, the dev server hangs and most of them time out.