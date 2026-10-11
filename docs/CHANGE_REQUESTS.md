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
- Status: open
- Resolution:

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
- Status: open
- Resolution:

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
- Status: open
- Resolution:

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
- Status: open
- Resolution:
