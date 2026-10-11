The social layer is built and pushed to feat/social in 7 commits; nothing is merged into main. Typecheck, lint, the build and all 176 unit tests pass. All 84 e2e tests pass on port 3005 (social plus the existing specs, desktop and mobile), but only when run with --workers=2. The reason is a bug in the shared DB client, explained below.

The DB bug (CR-S04 — please read). The shared client in src/db/index.ts uses max: 5. With more than 5 queries in flight at once, some of them never return through Supabase's pooler. I reproduced it: 12 parallel queries with max: 5 left 2 hanging until the statement timeout, while max: 20 finished all 12 in about 90 ms. In dev, profile pages took about 29 s, and under parallel e2e load even /today (not mine) took 100 s. That's why e2e needs --workers=2 for now. I worked around it in social code only (db-limit.ts keeps at most 3 social queries in flight). Any other session with a large Promise.all of queries will hit the same hang until src/db/index.ts is fixed.

What I built (subagents did friends, feed, leaderboard and challenges; I wrote the core and the profile page, then reviewed and fixed their work):
- Profiles /u/[username]: any member sees the header and friend button. Friends and the user also see:
  - streak, hours this week, problems solved per language, patterns mastered;
  - a C++ / Python / combined mastery heatmap with a "Compare with me" overlay and the patterns they've mastered that you haven't;
  - solved problems linking to the problem page;
  - recent activity.

  Solution code shows only if the owner shares it.
- Friends: tabs for friends, requests (accept/decline), sent (cancel) and find members with search.
- Feed: friendly copy for all 11 event types with links, five toggleable emoji reactions showing who reacted, and "Load more".
- Leaderboard: hours, solved, streak, patterns mastered and best sprint. Week/all-time (or current/best-ever) toggles and a language filter where they apply; state lives in the URL.
- Challenges: ChallengeButton and a "New challenge" button with problem search, then incoming / sent / completed tabs. Completed challenges show both people's outcome and time side by side.

Streaks and "this week" are calculated in UTC, because no per-user time zone is stored.

Change requests filed in docs/CHANGE_REQUESTS.md:
- CR-S01: one-line hook in the onboarding action to call autoFriendInviter. Stage 0 hadn't wired auto-friending, so new invitees won't be friended with their inviter until this lands.
- CR-S02: the problems session should call completeChallengesForAttempt after each attempt and place ChallengeButton on problem pages. Until then, /challenges completes challenges when the recipient next opens it.
- CR-S03: add a challenges.accepted_at column. Without it, an attempt made after the challenge was sent but before it was accepted can complete it.
- CR-S04: the DB client fix above.

Functions other sessions can use:
- completeChallengesForAttempt(attemptId) in @/features/social/challenges
- <ChallengeButton problemId /> in @/features/social/components/challenge-button (needs the app shell)
- computeMastery(userId) / computeMasteryForUsers(ids), getUserStats(ids), getBestSprints
- autoFriendInviter(userId), getFriendStatus
- <FeedList> / getFeedPage

Known gaps:
- computeMastery is my own version, marked TODO to swap for the patterns session's helper in Stage 2. A pattern counts as mastered when its score reaches 80%: half from FSRS template stability (21 days = full), half from solving 3 of its problems.
- pattern_mastered events count only in the combined view, since they carry no language.
- Sending the same challenge twice at the exact same moment could create a duplicate (no unique index).
- While the e2e specs run, their temporary data briefly shows up in the test users' feeds. Everything was cleaned up afterwards: I checked that no temp users, problems or events remain, and the test_admin/test_member friendship is still accepted.