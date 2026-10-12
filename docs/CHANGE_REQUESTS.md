# Change requests

Feature sessions **must not edit shared files** they do not own. Instead, append a request here
and keep working against the current contract (stub or work around it locally if needed).
The integrator reviews requests, applies accepted ones, and updates the status.

Shared files that need a request:

- `src/db/schema.ts` and `src/db/index.ts` (and therefore `drizzle/**` migrations)
- `src/lib/**` (auth, settings, srs, sessions, activity, social, language, supabase, use-language, utils)
- `src/types/**`
- Shared components: `src/components/shared/**`, `src/components/shell/**`, `src/components/providers/**`, `src/components/ui/**`
- Auth and routing: `src/proxy.ts`, `src/app/login/**`, `src/app/auth/**`, `src/app/invite*/**`, `src/app/onboarding/**`
- Navigation (nav items live in the shell), root/app layouts, `package.json` (new dependencies)

## How to file a request

1. Add a new entry at the **bottom** of the "Requests" section using the template below.
2. One request per entry. Be specific: exact column/function signature you want and why.
3. Set `Status: open`. Only the integrator changes status.
4. Mention the request in your session's final report.

Status values: `open` (new) -> `accepted` (will do) -> `done` (merged) or `rejected` (with a reason).
Urgency: `blocking` (can't finish the feature without it), `soon` (workaround in place), `nice-to-have`.

### Template

```md
### CR-NNN: <short title>
- Date: YYYY-MM-DD
- Session / feature: <e.g. Session 3 — Flashcards>
- File(s): <paths>
- Requested change: <what exactly; include signatures / column definitions>
- Reason: <why the current contract isn't enough>
- Urgency: blocking | soon | nice-to-have
- Status: open
- Resolution: <filled in by the integrator>
```

## Requests

<!--
Example (commented out — copy the shape, not the content):

### CR-001: Add `suspended` flag to flashcards
- Date: 2026-10-12
- Session / feature: Session 4 — Flashcards
- File(s): src/db/schema.ts, src/lib/srs/index.ts
- Requested change: add `suspended boolean not null default false` to `flashcards`; have
  `getDueReviewItems()` skip review items whose flashcard is suspended.
- Reason: users want to hide cards they already know without deleting their review history.
- Urgency: soon (filtering client-side for now)
- Status: open
- Resolution:
-->

### CR-002: `pairKey` for cross-language syntax flashcards
- Date: 2026-10-12
- Session / feature: Content session (owner of /content)
- File(s): src/db/seed/content-schema.ts, src/db/seed/content.ts, src/db/schema.ts (+ migration)
- Requested change: add nullable `pair_key text` to `flashcards` (index on it), an optional
  `pairKey: slug.nullable().default(null)` to `flashcardContentSchema`, and write it in `seedContent`.
  Two seeded syntax cards that share a `pairKey` ask the same operation in C++ and Python, so the
  flashcards UI can show "see the Python version" or quiz both sides together.
- Reason: the seed schema is a zod `strictObject`, so an extra `pair_key` field in flashcards.json makes
  `npm run db:seed` and the CI content test fail. It can't simply be ignored.
- Workaround in place: the pair is encoded in the card key instead: `syntax.<pair-key>.cpp` and
  `syntax.<pair-key>.python` (e.g. `syntax.heap-max.cpp`). `content/validate.ts` checks that both sides
  exist with the matching `language`. Once the column lands, the seeder can derive it with
  `/^syntax\.(.+)\.(cpp|python)$/.exec(key)?.[1] ?? null`, so no keys have to change (and keys must never change).
- Urgency: nice-to-have
- Status: rejected
- Resolution: Deferred: pairs are derivable from the key (`syntax.<pair>.<lang>`) and nothing would read a column. The key convention is documented in CONTRACTS §14 and the compare view now parses it (E-1). Revisit if a feature needs to query pairs in SQL.

### CR-PAT-1: Batch read helpers for template review items in `@/lib/srs`
- Date: 2026-10-12
- Session / feature: Session 1 — Patterns & drills
- File(s): src/lib/srs/index.ts
- Requested change: add two read-only helpers:
  - `getReviewItemsByType(userId: string, itemType: ReviewItemType, opts?: { refIds?: string[]; language?: Language }): Promise<ReviewItem[]>`
    — all of a user's items of one type (optionally limited to some refs/language), one query.
  - `getUserIdsWithMatureItem(userIds: string[], itemType: LanguageItemType, refId: string, minIntervalDays = 21): Promise<{ userId: string; language: Language }[]>`
    — which of the given users have a card in the Review state with `scheduled_days >= minIntervalDays`.
- Reason: `/patterns` shows mastery per pattern × language and the pattern page shows "Friends who've
  mastered this". With only `getReviewItem` that's 2 queries per pattern (and one per friend). Until this
  lands, `src/features/patterns/srs-adapter.ts` does these two read-only selects on `review_items` directly
  (no writes; scheduling still goes only through `ensureReviewItem` / `recordReview`). Swapping the adapter's
  bodies for the lib calls is a 10-line change.
- Urgency: soon (local read-only adapter in place)
- Status: done
- Resolution: Merged into one bulk-read API in `@/lib/srs`: `getReviewItems(userId | userIds, { types, language, refIds })` and `getUserIdsWithMatureTemplate(userIds, patternId)`. `src/features/patterns/srs-adapter.ts` is deleted.

### CR-PAT-2: Drop dead pooled DB connections (`idle_timeout`) in `src/db/index.ts`
- Date: 2026-10-12
- Session / feature: Session 1 — Patterns & drills
- File(s): src/db/index.ts
- Requested change: `postgres(url, { prepare: false, max: 5, idle_timeout: 20, max_lifetime: 60 * 30, connect_timeout: 10 })`.
- Reason: while running e2e against the shared Supabase transaction pooler, a long-lived `next dev` process
  ended up with every DB-backed request hanging (requests of 30s–2min, then all auth pages timing out) while
  non-DB routes and fresh connections from a script answered in ~20ms. postgres-js with no `idle_timeout` keeps
  idle sockets forever; when the pooler drops them, queries wait on dead sockets. Closing idle connections
  after 20s (the postgres-js recommendation for serverless/poolers) avoids this. Restarting the dev server was the workaround.
- Urgency: soon
- Status: done
- Resolution: Fixed with CR-R05/CR-501/CR-S04 in `src/db/client.ts`: idle/lifetime/connect timeouts plus an in-flight limit equal to the pool size (the real cause was pipelining, see CR-R05).

### CR-PAT-3: Record the drill mode on `template_drills`
- Date: 2026-10-12
- Session / feature: Session 1 — Patterns & drills
- File(s): src/db/schema.ts (+ migration)
- Requested change: add `source_language language null` to `template_drills` (null = written from memory;
  set = translate drill from that language).
- Reason: translate drills are saved as normal drills for the target language (per spec), so history can't
  show which drills were translations. Nothing depends on it today; the history would show a "Translated from C++" tag.
- Urgency: nice-to-have
- Status: rejected
- Resolution: Deferred: no consumer yet and it needs a migration. Revisit when drill history shows a translation tag.

### CR-101: Add `recharts` dependency
- Date: 2026-10-12
- Session / feature: Session 2 — Problems & mistakes (feature 10, mistake log)
- File(s): package.json, package-lock.json
- Requested change: add `recharts` (^3.x) to `dependencies`.
- Reason: the mistake-log spec asks for recharts charts (counts by category / by pattern over time with a
  language split). It isn't installed and parallel sessions can't touch `package.json`.
- Urgency: soon — workaround in place: lightweight SVG/CSS charts in `src/features/mistakes/charts/`
  driven by the same `getMistakeStats()` data shape, so they can be swapped for recharts later.
- Status: rejected
- Resolution: Not for now: the hand-built SVG/CSS charts work, have table views for accessibility and add no bundle weight. Revisit if the charts need more interaction.

### CR-102: Bulk read of a user's review items in `@/lib/srs`
- Date: 2026-10-12
- Session / feature: Session 2 — Problems & mistakes (feature 3, problem tracker)
- File(s): src/lib/srs/index.ts
- Requested change: `getReviewItems(userId, opts?: { types?: ReviewItemType[]; language?: Language; refIds?: string[] }): Promise<ReviewItem[]>`
  — every review item (due or not) matching the filter, in one query, no creation.
- Reason: the /problems table shows a per-language status for every problem. Only `getDueItems` (due items)
  and `getReviewItem` (one item, N+1) exist, so "mastered" can't use FSRS stability/state without N+1 queries
  or reading `review_items` directly (which the contract forbids).
- Urgency: nice-to-have — workaround in place: "due" comes from `getDueItems(userId, { types: ["problem"], limit: 1000 })`
  and "mastered" is derived from attempts (latest two attempts in that language solved clean and not due).
- Status: done
- Resolution: `getReviewItems(userId, { types, language, refIds })` in `@/lib/srs`.

### CR-501: DB client wedges permanently under concurrent load through the transaction pooler
- Date: 2026-10-12
- Session / feature: Session 5 — Sprints, Flashcards & Mock (feat/sprints-flashcards-mock)
- File(s): src/db/index.ts
- Requested change: harden the postgres-js client, e.g.
  `postgres(url, { prepare: false, max: 5, max_pipeline: 1, idle_timeout: 20, connect_timeout: 10 })`,
  and verify against the e2e suite run in parallel. If that is not enough, consider the session pooler (port 5432)
  for local dev.
- Reason: running several e2e specs in parallel against `next dev` (~8 concurrent page loads/actions) puts the
  process's `db` into a state where **every** DB-backed request hangs forever (signed-in pages, `/invite/<token>`),
  until the dev server restarts. The same specs pass reliably with `--workers=1`. Observed while it was wedged
  (`pg_stat_activity`): a Supavisor server connection `state = active`, `wait_event = ClientRead`, with an open
  transaction 2.5 minutes old on a `select … from review_items` (recordReview's transaction). Postgres was
  waiting for the client to finish sending the query, i.e. the client and the transaction-mode pooler got out of
  sync. There were no lock waits. Other worktrees' dev servers (e.g. :3002) showed the same hang. A standalone script
  with 30 concurrent selects and 8 transactions on `max: 5` did NOT reproduce it, so `max_pipeline: 1` is a
  likely fix, not a proven one. Production (Vercel, a pool per instance) is probably less exposed but not immune.
- Urgency: soon (workaround: feature code avoids large `Promise.all` fan-outs, and e2e runs with `--workers=1`)
- Status: done
- Resolution: Root cause confirmed: when every pooled connection is busy, postgres-js pipelines the next query onto a busy connection (even with `max_pipeline: 1`, which only takes effect after the first pipelined send), and Supavisor in transaction mode never answers it. `src/db/client.ts` caps in-flight queries and transactions at `max` so queries only go to idle connections. Bursts of 8, 12, 20 and 50 queries plus transactions now all resolve (`src/db/client.test.ts` runs this against the real pooler when DATABASE_URL is set). Feature workarounds removed.

### CR-502: score fields on the `sprint_completed` activity payload
- Date: 2026-10-12
- Session / feature: Session 5 — Recognition sprints
- File(s): src/lib/activity/index.ts (`ActivityPayloads`)
- Requested change: `sprint_completed: { name: string; problemsSolved: number; minutes: number;
  language: Language | null; total?: number; avgResponseMs?: number; kind?: "recognition"; firstAttemptId?: string }`.
- Reason: sprints are language-neutral and need a score out of a total. There is no sprints table, so this event is
  the per-sprint record used for "best sprint scores among friends" and sprint history. Today sprints post
  `problemsSolved = correct`, `name = "Recognition sprint · 17/20"`, `language = preferredLanguage` (required by the
  type), plus the extra fields above via `ActivityPayloads["sprint_completed"] & SprintPayloadExtras`
  (src/features/sprints/core.ts). The feed renderer (social) can show `problemsSolved/total` once this lands.
- Urgency: soon (extra fields already written; nothing breaks)
- Status: done
- Resolution: `sprint_completed` is `{ name, problemsSolved, minutes, language: Language | null, kind?, total?, avgResponseMs?, firstAttemptId? }`; sprints post `language: null`.

### CR-503: read-only SRS helpers for "which refs has this user started" and deleting a review item
- Date: 2026-10-12
- Session / feature: Session 5 — Flashcards
- File(s): src/lib/srs/index.ts
- Requested change:
  1. `getReviewedRefIds(userId, itemType, opts?: { createdSince?: Date }): Promise<string[]>` (or an equivalent
     SQL fragment usable in joins), plus `countItemsCreatedSince(userId, itemType, since)`.
  2. `deleteReviewItem(userId, itemType, refId, language?)`.
- Reason: (1) flashcard study and the deck overview need "new = no review item yet" and "new cards introduced today"
  (the `newFlashcardsPerDay` cap). Today src/features/flashcards/queries.ts does this with direct **read-only**
  joins on review_items (getDeckOverview, getStudyQueue, countNewIntroducedToday). (2) Deleting a custom flashcard
  leaves an orphaned review item (already hidden by getDueItems/getReviewStats).
- Urgency: nice-to-have
- Status: done
- Resolution: (1) Not added: `countNewFlashcardsIntroducedSince` moved into `@/lib/srs`, and the flashcard deck queries' read-only joins on review_items stay in the feature for now. (2) `deleteReviewItem(userId, itemType, refId, language?)` added and used when a custom card is deleted.

### CR-504: per-user time zone for "today" boundaries
- Date: 2026-10-12
- Session / feature: Session 5 — Flashcards
- File(s): src/db/schema.ts (`user_settings`), src/lib/settings
- Requested change: `time_zone text not null default 'UTC'` (IANA), exposed by getUserSettings.
- Reason: the daily new-flashcard cap (and server-formatted dates in sprint/mock history) use a UTC day.
- Urgency: nice-to-have
- Status: done
- Resolution: Implemented with CR-R04: `user_settings.time_zone`.

### CR-R01: Record `src/features/review/` as a Today/dashboard feature folder
- Date: 2026-10-12
- Session / feature: Session 4 — Today & dashboard (features 7–9)
- File(s): docs/CONTRACTS.md (§2 route ownership table)
- Requested change: list `src/features/review/` (review queue, session planner, time-zone helper) next to
  `src/features/dashboard/` for session 4, in place of `src/features/today/`.
- Reason: the session brief puts the planner at `src/features/review/planner.ts`. The table in CONTRACTS.md
  says `src/features/today/`. Nothing lives in `src/features/today/`.
- Urgency: nice-to-have
- Status: done
- Resolution: CONTRACTS §2 now lists `src/features/review/` and `src/features/dashboard/` for Today & dashboard.

### CR-R02: Bulk read helpers in `@/lib/srs`
- Date: 2026-10-12
- Session / feature: Session 4 — Today & dashboard
- File(s): src/lib/srs/index.ts
- Requested change: add read-only helpers that use the existing language/visibility filter:
  - `getItemsReviewedSince(userId, since: Date, opts?: { types?: ReviewItemType[]; language?: Language }): Promise<(ReviewItem & { lastReviewedAt: Date })[]>`
    returns the distinct items that have a review_logs row at or after `since`.
  - `getDueForecast(userId, opts: { days: number; timeZone?: string; language?: Language; now?: Date }): Promise<{ date: string; count: number }[]>`
    counts items per local due date; overdue items go into today.
  - `listReviewItems(userId, opts?: { types?: ReviewItemType[]; language?: Language }): Promise<ReviewItem[]>`.
  - `countNewFlashcardsIntroducedSince(userId, since: Date): Promise<number>` (needed for the daily new-card cap across visits),
    plus per-language counts of template items in review state with stability >= N, and the local dates of review logs (for streaks).
- Reason: /today needs "reviewed today" to mark templates and problems done. /dashboard needs a 14-day forecast and
  every template card for the mastery formula. Getting these one item at a time with `getReviewItem` means N+1 queries.
  For now, read-only adapters live in `src/features/review/srs-read.ts` and `src/features/dashboard/srs-read.ts`.
  They copy the flashcard visibility rule and never write. All writes go through `recordReview`.
- Urgency: soon (the adapters work)
- Status: done
- Resolution: `getItemsReviewedSince`, `countNewFlashcardsIntroducedSince`, `getDueCountsByLocalDate`, `reviewLocalDatesQuery`, `countMatureTemplates` and `getReviewItems` are in `@/lib/srs`; both `srs-read.ts` adapters are deleted.

### CR-R03: `getMistakeStats` signature for `src/features/mistakes/stats.ts`
- Date: 2026-10-12
- Session / feature: Session 4 — Today & dashboard (asks Session 2 — Problems & mistakes)
- File(s): src/features/mistakes/stats.ts (owned by session 2)
- Requested change: export
  `getMistakeStats(userId: string, opts?: { language?: Language }): Promise<MistakeStats>` where
  `MistakeStats = { total: number; last30Days: number; byCategory: Record<MistakeCategory, number>; topPatterns: { patternId: string; slug: string; name: string; count: number }[] }`.
  The `language` filter keeps mistakes in that language and mistakes with a null language.
  The type is in `src/features/dashboard/types.ts`. It could move to `@/types` or the mistakes feature.
- Reason: the dashboard's mistake panel needs it, and CONTRACTS.md doesn't document a signature. Until it lands,
  `src/features/dashboard/mistake-stats.ts` has a local implementation (marked TODO Stage 2). When it lands, that
  file becomes a one-line re-export.
- Urgency: nice-to-have
- Status: rejected
- Resolution: The real, richer `getMistakeStats(userId, now?)` exists in the mistakes feature. `src/features/dashboard/mistake-stats.ts` is now an adapter over it (D-1); the signature is documented in CONTRACTS.

### CR-R04: Store the user's time zone
- Date: 2026-10-12
- Session / feature: Session 4 — Today & dashboard
- File(s): src/db/schema.ts (`user_settings`), src/lib/settings, ideally a shared `getUserTimeZone()` in `@/lib`
- Requested change: add `time_zone text not null default 'UTC'` to `user_settings`, set it from the browser
  (onboarding/settings or once in the shell), and expose it from `getUserSettings`.
- Reason: "due today", "done today", streaks and weekly hours depend on the user's local day. For now
  `src/features/review/timezone.ts` reads a `mnemo_tz` cookie that `<TimeZoneSync />` sets on /today and
  /dashboard, and falls back to UTC. Other features (leaderboards, "one drill_completed per day") need the same thing.
- Urgency: soon (the cookie works)
- Status: done
- Resolution: `user_settings.time_zone text not null default 'UTC'`, exposed by `getUserSettings`. The shell's `TimeZoneSync` saves the browser zone with `setTimeZoneAction`; `getRequestTimeZone()` reads the setting.

### CR-R05: DB pool hangs once more queries are in flight than `max` (Supabase transaction pooler)
- Date: 2026-10-12
- Session / feature: Session 4 — Today & dashboard (affects every session)
- File(s): src/db/index.ts
- Requested change: investigate and fix the shared client. Reproduced with bare `postgres` 3.4.9
  (`prepare: false`) against `DATABASE_URL` (transaction pooler, port 6543), with no app code involved. When a
  burst has more queries than `max`, the queries that queue behind a busy connection never resolve, and that
  connection stays dead afterwards. Results of bursts against `select id from patterns limit 1` (`max: 5`):
  `1,1,1,6,1` gives `1/1 1/1 1/1 5/6 1/1`, and `8,8,8` gives `8/8 6/8 3/8`. With `max: 1`, `1,2,2,1` gives
  `1/1 1/2 0/2 0/1`. Bursts of `max` or fewer never fail. `max_pipeline: 1`, `prepare: true` and
  `fetch_types: false` don't fix it. In the dev server this wedges the whole pool: after one `/dashboard` load,
  even `/settings` hangs until the server restarts. Options to try: set `idle_timeout`/`max_lifetime`, put a
  concurrency limiter in front of the client, use the session pooler or a direct connection for the server,
  or check Supavisor settings and the Supabase status page. It may also be load from the six parallel sessions.
- Reason: once concurrent requests from a few users exceed the pool, every page can hang. To reduce the risk,
  /today, /dashboard and the session builder now load in batches of 5 or fewer concurrent queries.
- Urgency: blocking (e2e runs hang)
- Status: done
- Resolution: See CR-501: fixed in `src/db/client.ts`, and the batching in /today, /dashboard, the planner and mastery is back to plain `Promise.all`.

### CR-S01: Auto-friend new members with their inviter
- Date: 2026-10-12
- Session / feature: Session 6 — Social
- File(s): src/app/onboarding/actions.ts
- Requested change: after `await recordActivity(profile.userId, "joined", …)` in the onboarding action, add
  `await autoFriendInviter(profile.userId);` imported from `@/features/social/friends`. The function is idempotent,
  does nothing when `invited_by` is null or the inviter's profile is gone, and upgrades an existing pending/declined
  row to accepted. (Doing it at onboarding rather than in the auth-callback transaction means the friendship only
  appears once the new member has a real username.)
- Reason: the spec wants invitees to start out as friends with whoever invited them; the onboarding/auth code is Stage 0-owned.
- Urgency: soon (function implemented and unit-tested; just needs the one-line hook)
- Status: done
- Resolution: The onboarding action calls `autoFriendInviter(profile.userId)` after recording `joined`; covered by an invite round-trip test (`src/app/onboarding/actions.test.ts`).

### CR-S02: Call `completeChallengesForAttempt` from the attempt flow (Stage 2 / Problems)
- Date: 2026-10-12
- Session / feature: Session 6 — Social (for Session 2 — Problems)
- File(s): src/features/problems/** (attempt submit action)
- Requested change: after inserting an attempt (and its review), call
  `await completeChallengesForAttempt(attempt.id)` from `@/features/social/challenges`. It completes any accepted
  challenge for that problem (matching language, or any language when the challenge has none) when the outcome is
  `solved_clean`/`solved_hints`, and posts `challenge_completed`. It's idempotent and costs one query when nothing matches.
  Also place `<ChallengeButton problemId={problem.id} />` (from `@/features/social/components/challenge-button`)
  on the problem page, and honour `?language=<lang>&challenge=<id>` query params as the initial language.
- Reason: challenges auto-complete on the recipient's solve. Until this is wired, `/challenges` reconciles on load
  (`reconcileChallengesFor`), so completion still happens the next time the recipient opens the page.
- Urgency: soon (fallback in place)
- Status: done
- Resolution: The problem attempt action and the mock finish call `completeChallengesForAttempt`; the problems feature's own completion logic and `reconcileChallengesFor` are deleted. `ChallengeButton` is on /problems/[slug], which honours `?language`, `?challenge` (with a banner) and `?from=today`.

### CR-S03: Add `challenges.accepted_at`
- Date: 2026-10-12
- Session / feature: Session 6 — Social
- File(s): src/db/schema.ts (+ migration)
- Requested change: `acceptedAt: ts("accepted_at")` on `challenges`, set when the recipient accepts.
- Reason: "completes when the recipient solves it after accepting" needs the acceptance time. Today the social code uses
  `created_at` as the lower bound, so an attempt made between sending and accepting can count in the `/challenges`
  reconcile fallback (the direct `completeChallengesForAttempt` path is exact, since it runs at submit time and requires
  status `accepted`).
- Urgency: nice-to-have
- Status: done
- Resolution: `challenges.accepted_at`, set on accept; completion requires an attempt started at or after it. Existing accepted challenges were backfilled with `created_at`.

### CR-S04: Shared postgres-js client hangs when more than 5 queries are in flight
- Date: 2026-10-12
- Session / feature: Session 6 — Social (affects every feature)
- File(s): src/db/index.ts
- Requested change: avoid query pipelining through the Supabase transaction pooler. The quickest fix is to raise
  `max` (for example `max: 10`, with `idle_timeout: 20` so serverless instances let go of their connections) and
  ask features to keep parallel fan-outs small. A sturdier fix is a tiny in-client semaphore that caps in-flight
  queries at `max`.
- Reason: reproducible against the dev Supabase pooler (port 6543, `prepare: false`). Running 12 parallel drizzle
  selects with `max: 5` left 2 of them hanging until the statement timeout. With `max: 20`, all 12 finished in about
  90 ms. postgres-js pipelines the extra queries onto busy connections, and some of those never return through
  Supavisor. In dev this showed up as `/u/[username]` taking about 29 s. Social now routes its parallel queries
  through `src/features/social/db-limit.ts` (at most 3 in flight) as a workaround. Any other feature that uses a big
  `Promise.all` of queries will hit the same hang.
- Urgency: soon (workaround in social only)
- Status: done
- Resolution: See CR-501. `src/features/social/db-limit.ts` is deleted.
