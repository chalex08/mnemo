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
- Status: open
- Resolution:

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
- Status: open
- Resolution:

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
- Status: open
- Resolution:

### CR-504: per-user time zone for "today" boundaries
- Date: 2026-10-12
- Session / feature: Session 5 — Flashcards
- File(s): src/db/schema.ts (`user_settings`), src/lib/settings
- Requested change: `time_zone text not null default 'UTC'` (IANA), exposed by getUserSettings.
- Reason: the daily new-flashcard cap (and server-formatted dates in sprint/mock history) use a UTC day.
- Urgency: nice-to-have
- Status: open
- Resolution:
