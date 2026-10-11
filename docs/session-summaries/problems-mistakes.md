Features 3 and 10 are built, committed in four commits and pushed to feat/problems-mistakes (not merged). Build, typecheck, lint and unit tests (135) pass. None of the Playwright e2e specs have passed yet: they're written and lint-clean, but they never got past sign-in.

Why e2e is blocked: the dev server I started on port 3002 stopped getting database connections. Every request that touches the database waits 30 seconds and then gives up, and that includes loginAs and the existing signed-in.spec.ts. The database itself answers fine when queried directly. I tried to kill the server process (PID 13260) and the permission check blocked it. To unblock, stop that process (e.g. ! taskkill /PID 13260 /F), start next dev --port 3002, then run:
PORT=3002 npx playwright test e2e/problems-list.spec.ts e2e/problem-detail.spec.ts e2e/mistakes.spec.ts
Selectors will probably need small fixes on the first real run.

What I built
- /problems: a table (cards on phones) with filters for list, pattern, difficulty, language and status, plus search, sort, 50 per page and filters kept in the URL.
  - Status is per language, computed from your attempts plus the review items that are due now.
  - "Mastered" means the last two attempts were solved clean and it isn't due. It's based on attempts because the review-item stats can't be read in bulk yet (CR-102).
- /problems/[slug]: title, LeetCode link, summary and a "Hide patterns" switch, then the attempt flow:
  - A countdown from your timer setting, then the "Time's up — read the solution on LeetCode, then come back." prompt.
  - Outcome, code, a required key insight and optional notes.
  - For "read solution" or "failed", a recall step: you rewrite the code from memory and see a diff against the reference. The recalled code is what gets saved.
  - An optional inline mistake.
  - Saving records the attempt, schedules the redo for that language, ends the study session (review for a due redo, otherwise new_problem) and posts problem_solved or problem_redo. A first attempt that fails posts nothing.
  - Also completes challenges: saving marks matching open challenges completed and posts challenge_completed. The Social session should know this happens.
  - After you submit, it shows your past key insights and, if you've solved it in the other language, your two solutions side by side.
- Friends' solutions: locked until you've made your own first attempt. No friend data is sent to the browser before then. Each friend's code is fetched on demand, and the server re-checks friendship, their share setting and your attempt every time.
- One fix after review: the history list was putting past key insights in the page data before you'd submitted a redo. History rows now load the insight and code only when you expand a row.
- /mistakes: your own mistakes only, with filters by category, pattern and language (25 per page), log and delete, your top 3 failure modes in the last 30 days, and charts by category, by pattern and per week, each split by language.
  - Not recharts: recharts isn't installed, so the charts are simple SVG/CSS built on the same data shape (CR-101).
- content/problems.json: 17 new problems (19 total), all using the only two patterns that exist so far. I didn't run db:seed, so the shared database still has just the original 2.

Functions other sessions can use
- getMistakeStats(userId, now?) in src/features/mistakes/stats.ts (for the dashboard)
- getFriendSolutions(viewerId, problemId) in src/features/problems/friends.ts
- insertMistakeFor, mistakeCategoryLabel and MISTAKE_CATEGORIES in src/features/mistakes/
- computeProblemStatus and STATUS_LABELS in src/features/problems/status.ts

Entries in docs/CHANGE_REQUESTS.md
- CR-101: add the recharts package.
- CR-102: a way to read all of a user's review items in one call, so "mastered" can use the spaced-repetition data.

Other known gaps
- Saving an attempt is a series of separate writes, not one transaction.
- Chart tooltips don't work on touch screens; each chart has a table view instead.
- The problem set can't grow beyond the two existing patterns until the patterns session adds more.