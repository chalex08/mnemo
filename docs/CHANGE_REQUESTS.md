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

### CR-R01: Record `src/features/review/` as a Today/dashboard feature folder
- Date: 2026-10-12
- Session / feature: Session 4 — Today & dashboard (features 7–9)
- File(s): docs/CONTRACTS.md (§2 route ownership table)
- Requested change: list `src/features/review/` (review queue, session planner, time-zone helper) next to
  `src/features/dashboard/` for session 4, in place of `src/features/today/`.
- Reason: the session brief puts the planner at `src/features/review/planner.ts`. The table in CONTRACTS.md
  says `src/features/today/`. Nothing lives in `src/features/today/`.
- Urgency: nice-to-have
- Status: open
- Resolution:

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
- Status: open
- Resolution:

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
- Status: open
- Resolution:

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
- Status: open
- Resolution:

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
- Status: open
- Resolution:
