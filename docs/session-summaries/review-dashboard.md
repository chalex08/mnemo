Features 7, 8 and 9 are built and pushed on feat/review-dashboard (3 commits, not merged). Build, typecheck, lint and all 221 unit tests pass. All 16 Playwright tests (desktop and mobile) pass on port 3003, but only with one worker, because of the issue below.

Blocking issue for every session (CR-R05). The shared DB client hangs against the Supabase transaction pooler. Whenever more queries are in flight than the pool's 5 connections, the extra ones never come back, and their connections stay dead. In the dev server, one /dashboard load wedged everything, including /settings, until a restart. I reproduced it with a bare postgres client and no app code, and none of max_pipeline: 1, prepare: true or fetch_types: false fixed it. Parallel e2e runs still hang. The fix belongs in src/db/index.ts, which I don't own, so it's filed as blocking. In my own pages I worked around it by loading in batches of 5 or fewer queries.

Feature 7 — /today
- Everything due today, grouped by type with counts and an overdue count. Shows the global language by default, with a "Both languages" switch.
- Flashcards and recognition items are reviewed inline:
  - Space reveals, 1–4 rate, and a progress bar tracks the session.
  - Recognition answers are rated automatically: correct is "good", correct but over 20s is "hard", wrong is "again".
- Templates and problems link to /drills and /problems/<slug> with language and from=today. They show "Done" once reviewed today, with a LanguageBadge.
- A callout links to /challenges when challenges are pending.

Feature 8 — session builder
- 20 / 45 / 90-minute presets or a custom value, plus C++ / Python / Both.
- The plan is a checklist kept for the day. Steps tick themselves off when the work shows up in the database, or you tick them by hand.
- The recognition sprint runs inline. Sprint answers count towards mastery but don't change review scheduling.
- The planning logic is a pure function in planner.ts with 75 unit tests.

Feature 9 — /dashboard
- Heatmap with C++ / Python / Combined views. A pattern's score out of 100 is:
  - 40% template recall: FSRS stability as a share of 21 days, capped at 100%.
  - 40% problems: your latest result on up to 3 of the pattern's problems.
  - 20% recognition accuracy: share correct of your last 20 attempts, needing at least 5 for full marks.

  80 or more counts as mastered. The formula is documented in src/features/dashboard/README.md.
- Weakest 5 patterns, with practise links.
- Study time: hours this week against your target, and the last 12 weeks.
- Streak: a streak_milestone is posted at 7, 30 and 100 days, at most once each.
- 14-day review forecast.
- C++ vs Python panel.
- Mistake panel.

Exports other sessions can use
- computeMastery(userId, language?) and computeMasteryByView(userId) from src/features/dashboard/mastery.ts. They don't check permissions, so a profile page must call canViewUserData first.
- getStreak, getStudyTime, getReviewForecast and getLanguageStats from src/features/dashboard/queries.ts.
- planSession and the link helpers from src/features/review/planner.ts.
- RecognitionReview (works for due reviews and sprints) from src/features/review/components/.

Change requests filed
- R01: your brief put the planner in src/features/review/, but the contracts list src/features/today/. I followed the brief.
- R02: bulk read functions in @/lib/srs. Until then, two read-only files in my folders query those tables directly; all writes go through recordReview.
- R03: a signature for getMistakeStats, since the contracts don't define one. My local version is marked TODO and becomes a one-line re-export once the problems session ships theirs.
- R04: a stored time zone. For now the browser sets a mnemo_tz cookie, falling back to UTC.
- R05: the pool hang above.

Known gaps
- If two /today or /dashboard loads happen at once, a milestone could be posted twice.
- Ending a study session when the tab closes is best effort.
- The dashboard commit on its own doesn't build, because it uses the time-zone helper added in the next commit. The branch tip is fine.
- My test fixtures clean up after themselves. Earlier runs that hung left 15 rows behind (all with my test prefixes), which I deleted. Demo profiles and friendships were never touched.

Files changed: src/app/(app)/today/**, src/app/(app)/dashboard/**, src/features/review/**, src/features/dashboard/**, e2e/today.spec.ts, e2e/dashboard.spec.ts, e2e/review-fixtures.ts, and docs/CHANGE_REQUESTS.md.