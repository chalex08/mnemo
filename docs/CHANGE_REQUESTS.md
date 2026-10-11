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
- Status: open
- Resolution:
