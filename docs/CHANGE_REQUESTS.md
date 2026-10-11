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
- Status: open
- Resolution:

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
- Status: open
- Resolution:

### CR-PAT-3: Record the drill mode on `template_drills`
- Date: 2026-10-12
- Session / feature: Session 1 — Patterns & drills
- File(s): src/db/schema.ts (+ migration)
- Requested change: add `source_language language null` to `template_drills` (null = written from memory;
  set = translate drill from that language).
- Reason: translate drills are saved as normal drills for the target language (per spec), so history can't
  show which drills were translations. Nothing depends on it today; the history would show a "Translated from C++" tag.
- Urgency: nice-to-have

### CR-101: Add `recharts` dependency
- Date: 2026-10-12
- Session / feature: Session 2 — Problems & mistakes (feature 10, mistake log)
- File(s): package.json, package-lock.json
- Requested change: add `recharts` (^3.x) to `dependencies`.
- Reason: the mistake-log spec asks for recharts charts (counts by category / by pattern over time with a
  language split). It isn't installed and parallel sessions can't touch `package.json`.
- Urgency: soon — workaround in place: lightweight SVG/CSS charts in `src/features/mistakes/charts/`
  driven by the same `getMistakeStats()` data shape, so they can be swapped for recharts later.
- Status: open
- Resolution:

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
- Status: open
- Resolution:
