# Mnemo Stage 1 gap report

Audit date: 2026-10-12. Each branch was checked against `docs/SPECS.md` (Sessions A–F and the Stage 2 plan), `docs/CONTRACTS.md` and the session summaries. One read-only auditor ran per branch, inspected `git diff main...<branch>`, read the files, and ran typecheck, unit tests and eslint in a temporary detached worktree. Migrations, seeds, e2e and `next build` were **not** run. No branch was modified.

Branch heads audited: content `aaf2e97`, patterns-drills `9dff6d8`, problems-mistakes `7c1ae81`, review-dashboard `c9926de`, sprints-flashcards-mock `6001f41`, social `0e89e58`.

## Summary

| Branch | Session | Spec done | Typecheck | Unit tests | Lint | Health | Main risk |
|---|---|---|---|---|---|---|---|
| feat/content | A: content | ~97% | pass | 58/58 | pass | Good | Conflicts with other branches' edits to `content/*.json` |
| feat/patterns-drills | B: patterns, drills | ~95% | pass | 172/172 | pass | Good | e2e specs race on shared data; its own mastery threshold |
| feat/problems-mistakes | C: problems, mistakes | ~88% | pass | 135/135 | pass | Good | Ignores `?language` / `?challenge` / `?from`; duplicated challenge logic; e2e never run |
| feat/review-dashboard | D: today, planner, dashboard | ~93% | pass | 221/221 | pass | Good | Stub shapes don't match the real `getMistakeStats` or social's `computeMastery` |
| feat/sprints-flashcards-mock | E: sprints, flashcards, mock | ~92% | pass | 145/145 | pass | Good | Compare view pairs 0 cards with real content; sprint score semantics |
| feat/social | F: social | ~95% | pass | 176/176 | pass | Good | Local mastery and sprint logic diverge from the real helpers |

Every branch is green and none edited foundation files (schema, `src/lib`, shared components, nav, `package.json`). Most remaining work is **cross-branch reconciliation**: each session built against stubs, and the stubs don't match the real implementations. Separately from the branches, there is one **foundation bug** (DB pool hang) that four sessions reported independently.

Two document problems found along the way:
- The spec file is `docs/SPECS.md`, not `SPEC.md`.
- The documents disagree on who owns content. SPECS gives all of `/content/` to Session A. CONTRACTS §2 gives `content/patterns.json` to Patterns and `content/problems.json` to Problems. Both of those sessions edited "their" file, which is why the content conflicts below exist. Update CONTRACTS §2 to make `/content/` Session A's.

---

## 1. Must fix before or during integration

**Legend:** 🟥 = blocks a first test with friends. 🟧 = wrong behaviour users will notice. 🟨 = correctness or data issue, low visibility.
"Own session" means a large, self-contained gap where the original session has the best context. "Stage 2" means a small gap or cross-branch wiring.

### Foundation (no single branch)

**F-1 🟥 The shared DB client wedges under concurrent queries.** Stage 2.
- **Spec:** CONTRACTS §4 (`src/db/index.ts` = `postgres(url, { prepare: false, max: 5 })`); Stage 2 step 9 (free tier, no function near the timeout).
- **Evidence:** four independent reports.
  - CR-PAT-2: dead pooled sockets after idle.
  - CR-R05: reproduced with bare postgres-js. A burst of more queries than `max` leaves queued queries unresolved and the connection dead. One `/dashboard` load then hangs `/settings` until restart.
  - CR-501: `pg_stat_activity` shows a Supavisor connection stuck in `ClientRead` mid-transaction (inside `recordReview`).
  - CR-S04: 12 parallel selects with `max: 5` leave 2 hanging.
  - Every branch now has its own workaround: social's `db-limit.ts` (a process-wide semaphore capped at 3), dashboard batches of ≤5, sprints running queries sequentially on purpose, and e2e with `--workers=1/2`.
- **Fix (one change in `src/db/index.ts`):** add `idle_timeout: 20, max_lifetime: 1800, connect_timeout: 10`, then try `max_pipeline: 1`. If the hang persists, add a small in-client concurrency limiter capped at `max`, or point the server at the session pooler (port 5432) and re-test. Verify by running the full e2e suite in parallel. Then remove the per-feature workarounds: delete `src/features/social/db-limit.ts` and restore `Promise.all` in sprints and dashboard. Do this **first**, before step 4 (seed) and step 5 (QA); otherwise QA results are noise.

**F-2 🟧 Three incompatible definitions of "mastered".** Stage 2.
- **Spec:** SPECS Session B ("template_mastered … document your threshold"), Session D ("computeMastery … so social can reuse it"), Session F (profile heatmap, leaderboard "patterns mastered").
- **Evidence:**
  - patterns-drills `src/features/patterns/mastery.ts:23-25`: FSRS state Review and `scheduledDays >= 21`. Drives the Mastered pill and the `template_mastered`/`pattern_mastered` events.
  - review-dashboard `src/features/dashboard/mastery-core.ts:4-36`: score = 0.4·template (stability/21) + 0.4·problems + 0.2·recognition, mastered at ≥80. Its language panel counts templates with "state 2 and stability ≥ 21".
  - social `src/features/social/mastery-core.ts`: (template + problems)/2 plus mastery events, no recognition.
  - The same user will see different mastery on `/patterns`, `/dashboard`, `/u/<name>` and the leaderboard.
- **Fix:**
  - Put a shared `isTemplateMature(item)` in `@/lib/srs/core` (one threshold; recommend `state === Review && scheduledDays >= 21`) and use it in patterns, dashboard and social.
  - Make the dashboard's `computeMasteryByView` the canonical pattern-mastery score.
  - Social becomes an adapter (see S-1).

### feat/content

**C-1 🟨 `content/*.json` conflicts with the other branches' edits.** Stage 2.
- **Spec:** SPECS Session A ("You own /content/").
- **Evidence:** feat/content has 27 patterns and 150 problems. feat/patterns-drills grew `patterns.json` to 23 patterns, 7 of which don't exist in content (`hash-map-counting`, `prefix-sum`, `fast-slow-pointers`, `linked-list-reversal`, `merge-intervals`, `graph-dfs`, `graph-bfs`). feat/problems-mistakes added 17 problems, 4 of them not NeetCode 150 (`sort-colors`, `merge-sorted-array`, `minimum-size-subarray-sum`, `boats-to-save-people`). No code or test on any branch references those 11 slugs. patterns-drills' `templates.test.ts` passes against content's 27 patterns.
- **Fix:** when merging patterns-drills and then problems-mistakes, resolve both files to the content version (`git checkout --ours content/patterns.json content/problems.json`), then run `npx tsx content/validate.ts`.

**C-2 🟨 Possible orphan pattern/problem rows in the dev DB.** Stage 2 (step 4).
- **Spec:** CONTRACTS §14 (the seed upserts and never deletes).
- **Evidence:** if anyone ran `db:seed` from the patterns or problems branch, rows for the 11 slugs above will linger and show in the UI. Not verified, because the audit didn't touch the DB.
- **Fix:** after seeding, find patterns and problems whose slug isn't in the content files and delete them after checking for dependent attempts or review items.

### feat/patterns-drills

**B-1 🟨 The e2e specs race each other and can delete each other's data.** Own session (or Stage 2 QA).
- **Spec:** SPECS rules ("Tests must create any extra data they need … and clean it up").
- **Evidence:** `e2e/patterns.spec.ts:30` and `e2e/drills.spec.ts:9` both drill `sliding-window` as test_member in the same language with `fullyParallel: true`. `cleanupDrillData` (`e2e/patterns-drills.helpers.ts:41-58`) deletes the review item if the test didn't create it, and deletes **every** `kind='drill'` study session since the test started.
- **Fix:** give each spec a different pattern, and delete study sessions by captured id.

**B-2 🟨 A leftover review item is in the shared DB** (per the session summary): test_member / C++ / sliding-window template. Stage 2. Delete it with the SQL in `docs/session-summaries/patterns-drills.md`.

### feat/problems-mistakes

**P-1 🟥 `/problems/[slug]` ignores `?language=`, `?challenge=` and `?from=today`.** Stage 2.
- **Spec:** SPECS Session D ("/problems/<slug>?language=<lang>&from=today"); Session F ("accepted ones link to /problems/[slug]?language=<lang>&challenge=<id>"); Stage 2 step 3 ("handle the ?challenge=<id> param on problem pages with a banner").
- **Evidence:** `src/app/(app)/problems/[slug]/page.tsx` has no `searchParams`. `src/features/problems/detail/attempt-flow.tsx:62` uses `useState(globalLanguage)`. The /today queue, session builder (`planner.ts:83,88`), challenge cards (`challenge-cards.tsx:32-34`) and profile solved list all emit these params. A Python redo from /today opens in C++.
- **Fix:** read `searchParams` in the page and pass an `initialLanguage` to `AttemptFlow`. Show a challenge banner when `?challenge=` is an accepted challenge addressed to the viewer. Optionally show "Back to Today" for `from=today`, as /drills already does.

**P-2 🟧 Challenge completion is duplicated with looser rules than social's.** Stage 2.
- **Spec:** SPECS Session F ("auto-completes when the recipient submits a solved_clean or solved_hints attempt … **after accepting** — implement completeChallengesForAttempt … for Stage 2 to call").
- **Evidence:** `src/features/problems/actions.ts:156-201` completes challenges inline. It also completes **pending** (not yet accepted) challenges and doesn't require the attempt to start after the challenge was created. Social's `completeChallengesForAttempt` (`feat/social:src/features/social/challenges.ts:199`) is the stricter, race-safe implementation.
- **Fix:** replace lines 156-201 with `await completeChallengesForAttempt(attempt.id)` after the attempt insert and `recordActivity` (around line 154). Delete `shouldCompleteChallenge` and its test.

**P-3 🟧 The `getMistakeStats` return shape doesn't match the dashboard stub.** Stage 2. See D-1.

**P-4 🟨 `problem_redo` is posted for failed and read-solution redos.** Stage 2 (one line).
- **Spec:** CONTRACTS §10 ("problem_redo — Problems (**later solve**)").
- **Evidence:** `src/features/problems/attempt-logic.ts:75-84`. The feed would say "redid X" after a failure.
- **Fix:** return `problem_redo` only when the outcome is a solve and earlier attempts in that language exist. Otherwise post nothing. Update the test.

**P-5 🟧 None of the three e2e specs has ever run.** Own session, or Stage 2 QA pass (b).
- **Spec:** SPECS rules ("at least one Playwright e2e test per page you own"; "Done means … tests all pass").
- **Evidence:** `e2e/problems-list.spec.ts`, `problem-detail.spec.ts` and `mistakes.spec.ts` exist. The summary says the dev server was wedged (F-1), so their selectors are unverified.
- **Fix:** run them on PORT=3002 once F-1 is fixed.

### feat/review-dashboard

**D-1 🟧 The dashboard mistake-panel stub won't accept the real `getMistakeStats`.** Stage 2.
- **Spec:** SPECS Session D ("a local stub matching the documented signature"); Stage 2 step 3 ("Dashboard mistake panel -> real getMistakeStats").
- **Evidence:**
  - Stub: `feat/review-dashboard:src/features/dashboard/mistake-stats.ts:20`, with types in `dashboard/types.ts:72-78`, signature `getMistakeStats(userId, opts?: { language?, now? })` → `{ total, last30Days, byCategory: Record<MistakeCategory, number>, topPatterns: { patternId, slug, name, count }[] }`.
  - Real: `feat/problems-mistakes:src/features/mistakes/stats.ts:20`, signature `getMistakeStats(userId, now?: Date)` → `{ total, last30Days, byCategory: CategoryStat[], byPattern: PatternStat[], topFailureModes, weekly }`.
  - A one-line re-export won't typecheck, and the stub's tests pass `{ language }`.
- **Fix:** keep `dashboard/mistake-stats.ts` as an adapter: `byCategory = Object.fromEntries(real.byCategory.map(c => [c.category, c.total]))`, `topPatterns = real.byPattern.slice(0, 3).map(p => ({ ...p, count: p.total }))`. Drop the language option and its test. Reject CR-R03 and document the real signature in CONTRACTS.

**D-2 🟨 `streak_milestone` can post twice.** Stage 2 (needs a migration or a lib change).
- **Spec:** SPECS Session D ("at 7, 30, and 100 days (once each)").
- **Evidence:** `src/features/dashboard/milestones.ts:17-32` reads, then inserts. It runs from `after()` on both `/today` and `/dashboard`, so two quick loads can double-post.
- **Fix:** add a partial unique index on `activity_events (user_id, (payload->>'days')) WHERE type = 'streak_milestone'` and make the insert ignore conflicts. The same treatment works for `template_mastered`, `pattern_mastered` and the daily `drill_completed` dedupe, which are also check-then-insert.

**D-3 🟨 The session builder's recognition sprint records no study time.** Own session (~5 lines) or Stage 2.
- **Spec:** SPECS rules ("All study time goes through src/lib/sessions").
- **Evidence:** `src/features/review/session-builder.tsx:276-293` renders `RecognitionReview mode="sprint"` without `useStudySession`.
- **Fix:** start a session on the first answer and end it in `onFinished`.

### feat/sprints-flashcards-mock

**E-1 🟧 The flashcard compare view shows 0 pairs with real content.** Stage 2 (after the content merge).
- **Spec:** SPECS Session E ("A 'compare' view shows paired C++ and Python cards side by side"); Session A ("paired cards … shared pair_key").
- **Evidence:** `src/features/flashcards/pairing.ts:7` matches `/^syntax-(cpp|python)-(.+)$/`, while feat/content encodes its 39 pairs as `syntax.<pair>.<cpp|python>` (see `content/validate.ts:24`). None of the hyphen-style keys pair up. A literal `pair_key` field would have failed the strict seed schema; the auditor confirmed this with main's `validateContent`.
- **Fix:** make `parseSyntaxKey` accept `/^syntax\.(.+)\.(cpp|python)$/` (keep the old form too), update `pairing.test.ts`, and document the key convention in CONTRACTS §14.

**E-2 🟧 The `sprint_completed` payload doesn't carry a real score.** Stage 2 (spans E and F).
- **Spec:** SPECS Session E ("post sprint_completed with score"); CONTRACTS §10 `{ name, problemsSolved, minutes, language }`.
- **Evidence:** `src/features/sprints/actions.ts:390-400` posts `problemsSolved = correct`, `language = preferredLanguage` (sprints are language-neutral) and extra `total`/`kind`/`avgResponseMs`/`firstAttemptId` fields (CR-502). Social's leaderboard (S-2) and feed copy treat these as "N problems in C++".
- **Fix:**
  - Accept CR-502: add optional `kind`, `total`, `avgResponseMs`, `firstAttemptId` and allow `language: Language | null`.
  - Post `language: null`.
  - Update social's feed copy to say "17/20 correct".

**E-3 🟨 The mock navigation guard only covers `/patterns` and `/drills` links.** Stage 2 (small).
- **Spec:** SPECS Session E ("Warn before navigating to pattern pages during an active mock").
- **Evidence:** `src/features/mock/components/active-mock.tsx:45,61-91`. It catches link clicks and `beforeunload`, but not `/problems/[slug]` (which shows pattern badges), back/forward, or anything after the user leaves `/mock/[id]`.
- **Fix:** add `/problems/` to `GUARDED_PATHS`. A shell-level guard is a nice-to-have.

### feat/social

**S-1 🟧 Local `computeMastery` differs from the real one in signature, shape and formula.** Stage 2.
- **Spec:** SPECS Session F ("write a local version behind the documented signature and mark it TODO"); Stage 2 step 3.
- **Evidence:**
  - Social `src/features/social/mastery.ts` (marked TODO at `:5`, and `mastery-core.ts:4`): `computeMastery(userId)` and `computeMasteryForUsers(ids)` → `{ …, cpp, python, combined: 0–1, mastered: Record<view, boolean> }`.
  - Real `feat/review-dashboard:src/features/dashboard/mastery.ts:113`: `computeMastery(userId, language?)` returns one view, with `score` 0–100, `level`, `mastered: boolean` and `components`. Each call runs 5 queries.
- **Fix:**
  - Add a batched `computeMasteryByViewForUsers(userIds)` to `dashboard/mastery.ts`, so the leaderboard doesn't run 5×N queries (risky under F-1).
  - Rewrite social's `computeMasteryForUsers` as a thin adapter (`cpp = byView.cpp[i].score / 100`, `mastered[view] = byView[view][i].mastered`).
  - Delete social's formula.

**S-2 🟧 The leaderboard "best sprint" ranks the raw correct count and filters by language.** Stage 2.
- **Spec:** SPECS Session F ("best sprint score").
- **Evidence:** `src/features/social/leaderboard/queries.ts:117-133` and `stats.ts:169-205` (`getBestSprints`) rank by `problemsSolved`, so a 30-item sprint beats a perfect 10. Sprints' own `getFriendsBestSprints` ranks by percentage.
- **Fix:** rank by `problemsSolved / total` (ties: more correct, then earlier) and show "8/10 (80%)". Ignore the language filter for recognition sprints. Or delegate to `getFriendsBestSprints`.

**S-3 🟧 Sprint stats are missing from profiles.** Stage 2.
- **Spec:** Stage 2 step 3 ("Social profile pages -> real computeMastery and getSprintStats").
- **Evidence:** feat/social has no `getSprintStats` stub or call (`git grep getSprintStats feat/social` finds nothing).
- **Fix:** add a small sprint panel to `/u/[username]`, using `getSprintStats(owner.userId)` behind the existing `canViewUserData` gate.

**S-4 🟥 Auto-friend on invite join isn't wired.** Stage 2 (one line, CR-S01).
- **Spec:** SPECS Session F ("Auto-friend: when someone joins via an invite …"); Stage 2 step 3.
- **Evidence:** `autoFriendInviter(userId)` exists, is idempotent and is tested (`src/features/social/friends.ts:155-178`). Main's `src/app/onboarding/actions.ts:58` records `joined` and does nothing else. Without this, every invited friend lands with zero friends, an empty feed and an empty leaderboard.
- **Fix:** call `await autoFriendInviter(user.id)` right after the `joined` `recordActivity`.

---

## 2. Cross-session wiring (Stage 2 step 3 and beyond)

| # | Hook | Provider (exists?) | Consumer (exists?) | Status / action |
|---|---|---|---|---|
| W1 | Dashboard mistake panel → real `getMistakeStats` | ✅ `feat/problems-mistakes:src/features/mistakes/stats.ts:20` `(userId, now?) → MistakeStats` | ✅ stub at `feat/review-dashboard:src/features/dashboard/mistake-stats.ts` (TODO Stage 2) | ⚠️ Shapes differ; needs an adapter (D-1) |
| W2 | Social profile and leaderboard → real `computeMastery` | ✅ `feat/review-dashboard:src/features/dashboard/mastery.ts:113` `(userId, language?)` + `computeMasteryByView(userId)` | ✅ local stub `feat/social:src/features/social/mastery.ts` (TODO Stage 2) | ⚠️ Shape and formula differ; needs a batched helper and an adapter (S-1, F-2) |
| W3 | Social profile → real `getSprintStats` | ✅ `feat/sprints-flashcards-mock:src/features/sprints/stats.ts:313` `(userId) → SprintStats`; `getConfusionPairs(userId, {limit?})` at `:283` | ❌ no stub or call site on social | Add a profile panel (S-3) |
| W4 | `<ChallengeButton problemId />` on `/problems/[slug]` | ✅ `feat/social:src/features/social/components/challenge-button.tsx` props `{ problemId, className?, size? }` (uses `useLanguage`, so it must render inside the shell) | ✅ slot: PageHeader `actions` in `feat/problems-mistakes:src/app/(app)/problems/[slug]/page.tsx:51-58` | Place it |
| W5 | `completeChallengesForAttempt(attemptId)` from the problem attempt flow | ✅ `feat/social:src/features/social/challenges.ts:199` → `Promise<string[]>`; `server-only`, no re-auth, idempotent | ✅ `feat/problems-mistakes:src/features/problems/actions.ts` (~line 154) | Replace the inline logic at `:156-201` (P-2) |
| W6 | `completeChallengesForAttempt` from mock attempts | ✅ same | ✅ `feat/sprints-flashcards-mock:src/features/mock/actions.ts` `finishMockAction`, after the `recordReview` loop (~line 136); ids in `mock.results[].attemptId` | Call it **after** the transaction commits, once per result. Outcomes can change until finish, so call at finish, not per problem |
| W7 | `?challenge=<id>` banner on problem pages | ✅ emitted by social challenge cards and the session planner (`planner.ts`, `&challenge=`) | ❌ problem page reads no `searchParams` | Build it (P-1) |
| W8 | `?language=<lang>&from=today` on problem pages | ✅ emitted by `/today`, the planner and profile solved lists | ❌ ignored | Build it (P-1) |
| W9 | `/drills?pattern=&language=&from=today` | ✅ emitted by `review/planner.ts:78` and dashboard weakest-5 | ✅ `feat/patterns-drills:src/app/(app)/drills/page.tsx:17-33` (auto-starts, "Back to Today") | ✅ Works as is |
| W10 | Auto-friend inviter on join | ✅ `feat/social:src/features/social/friends.ts:155` `autoFriendInviter(userId): Promise<boolean>` | ✅ main `src/app/onboarding/actions.ts:58` | One line (S-4) |
| W11 | Friends' solutions panel only after an attempt | ✅ `getFriendSolutions(viewerId, problemId)` at `feat/problems-mistakes:src/features/problems/friends.ts:47` | ✅ server-gated in `[slug]/page.tsx:39-44` and re-checked in `friends.ts:48` | ✅ Already correct. Nit: it appears only after "Done", not immediately after saving |
| W12 | Feed renders every activity type | ✅ `feat/social:src/features/social/feed/copy.ts:176-282` covers all 11 types | Producers: Problems ✅, Drills ✅ (incl. `pattern_mastered`), Mock ✅, Sprints ⚠️ (E-2), Dashboard ✅, Social ✅, onboarding ✅ | Fix the sprint copy after CR-502 |
| W13 | /today picks up every item type | ✅ generic `getDueItems` | Producers: drills, problems, flashcards, sprints, mock all call `ensureReviewItem` / `recordReview` with the correct language rules | ✅ Re-verify in QA (c) |
| W14 | Pending-challenges callout on /today | ✅ reads the `challenges` table directly (read-only count) | ✅ /challenges route on social | ✅ |
| W15 | Remove per-feature DB workarounds after F-1 | `src/features/social/db-limit.ts`, sequential queries in `sprints/page.tsx:20` and `sprints/stats.ts:318`, dashboard batching | — | After F-1 lands |
| W16 | Merge `srs-read.ts` and `srs-adapter.ts` copies into lib (if the bulk-read CR is accepted) | `src/features/patterns/srs-adapter.ts`, `src/features/review/srs-read.ts`, `src/features/dashboard/srs-read.ts` (they copy lib's visibility filter) | — | See the consolidated CR below |

---

## 3. Likely merge conflicts

No source file is touched by more than one branch. Only three paths overlap:

| File | Branches | Merge order impact | Resolution |
|---|---|---|---|
| `docs/CHANGE_REQUESTS.md` | all 6 | Conflicts on **every** merge after the first; all branches append at the bottom of "Requests" | Concatenate every branch's entries. IDs don't clash (CR-002, CR-PAT-1..3, CR-101..102, CR-R01..R05, CR-501..504, CR-S01..S04) |
| `content/patterns.json` | content, patterns-drills | Conflicts when patterns-drills merges (2nd) | Take content's version (C-1) |
| `content/problems.json` | content, problems-mistakes | Conflicts when problems-mistakes merges (3rd) | Take content's version (C-1) |

There are no conflicts in `package.json`, the lockfile, the schema, migrations, `src/lib` or shared components. **Semantic** conflicts to watch for, which git won't flag: the shape mismatches in W1, W2 and E-1, and the `sliding-window` slug now meaning *variable* window, with `sliding-window-fixed` added. E2E specs live in separate files, but they share the test accounts and data, and two cleanup helpers delete too broadly: `e2e/patterns-drills.helpers.ts:41-58` and `e2e/helpers/practice-db.ts:33`, which deletes every "review"-kind session for test_member since the test started. Both can wipe other specs' data when the full suite runs in parallel. Fix them before QA pass step 5.

---

## 4. Change requests (consolidated)

| CR | Branch | Request | Recommendation | Reasoning |
|---|---|---|---|---|
| CR-PAT-2, CR-R05, CR-501, CR-S04 | B, D, E, F | Fix the postgres-js client hang through the Supabase transaction pooler | **Accept, merged into one fix, do it first** | Same bug, reproduced four ways. See F-1 for the fix. It affects production for everyone |
| CR-PAT-1, CR-102, CR-R02, CR-503 (reads) | B, C, D, E | Bulk read-only helpers in `@/lib/srs` | **Accept as one API:** `getReviewItems(userId, { types?, language?, refIds? })`, `getItemsReviewedSince(userId, since)`, `getDueForecast(userId, { days, timeZone, language? })`, `getUserIdsWithMatureItem(userIds, type, refId)` | Removes three copies of lib's visibility filter, which is the real risk. Adapters become re-exports. Low urgency, since the adapters are read-only and correct |
| CR-503 (`deleteReviewItem`) | E | Delete a review item through lib | **Accept** | Needed when a user deletes a custom flashcard; the alternative is orphaned rows |
| *(new, from F-2)* | — | `isTemplateMature(item)` in `@/lib/srs/core` | **Add** | One definition of mastery across features |
| CR-S01 | F | Hook `autoFriendInviter` into onboarding | **Accept** | Required by the spec; one line; tested |
| CR-S02 | F | Call `completeChallengesForAttempt` from the attempt flow; place ChallengeButton; honour `?language` / `?challenge` | **Accept** (+ the mock path, W6) | This is Stage 2 step 3 |
| CR-S03 | F | `challenges.accepted_at` column | **Accept, low priority** | The spec says completion must come "after accepting". `created_at` is the wrong lower bound. Cheap nullable column |
| CR-502 | E | Optional `kind`, `total`, `avgResponseMs`, `firstAttemptId` on `sprint_completed`; `language: Language \| null` | **Accept** | Without a denominator, sprint scores and the leaderboard are wrong (E-2, S-2) |
| CR-R01 | D | CONTRACTS §2: Today/dashboard folder is `src/features/review/`, not `src/features/today/` | **Accept** | Doc-only; matches the spec |
| CR-R03 | D | Adopt the dashboard's proposed `getMistakeStats` shape | **Reject** | The real, richer implementation exists. Adapt the dashboard instead (D-1) |
| CR-R04, CR-504 | D, E | `user_settings.time_zone` | **Accept, low priority, as one change** | Streaks, "this week", the today queue and the one-drill-event-per-day rule all need local days. Until then, mount the dashboard's `TimeZoneSync` cookie in the shell so every feature can read it |
| CR-101 | C | Add `recharts` | **Reject for now** | The spec asked for recharts, but the hand-built SVG/CSS charts work, are accessible (table views) and add no bundle weight. Amend the spec note. Revisit if the charts need more interaction |
| CR-002 | A | `flashcards.pair_key` column | **Reject (defer)** | Pairs are already derivable from the key (`syntax.<pair>.<lang>`). Nothing would read a column. Document the key convention in CONTRACTS §14 and fix the compare view (E-1). Also, the CR's example key `syntax.heap-max.cpp` doesn't exist |
| CR-PAT-3 | B | `template_drills.source_language` for translate drills | **Defer** | Nice for history labels; no consumer yet; needs a migration |

---

## 5. Nice to have (not needed for a first test with friends)

**Patterns & drills**
- Show a LanguageBadge on the template viewer, side-by-side headers and linked-problem columns.
- Revalidate `/drills` after saving, so the due list doesn't go stale.
- Show drill-history dates in local time, not UTC.
- Reflect the category filter in the URL.
- Give feedback for `?pattern=<unknown>`.
- Strip one-line Python docstrings in the similarity score.
- Make the drill save atomic.

**Problems & mistakes**
- Wrap `saveAttemptAction` writes in a transaction.
- Hide past key insights in the history while a redo is idle, so they appear strictly after submission.
- Show the friends panel immediately after saving (`result.friendSolutions` is returned but never rendered).
- Exclude mock attempts from list status, to match the detail page.
- Add a language split to the per-pattern-over-time chart.
- Add an optional language filter on `getMistakeStats`.

**Today & dashboard**
- `/dashboard` batch 2 fires ~7 concurrent queries; this only matters until F-1 is fixed.
- In `getPlanProgressAction`, parse input with zod before mapping it.
- The session plan lives only in localStorage (per device); document it.
- Consolidate the duplicated `isValidTimeZone`.

**Sprints, flashcards, mock**
- Sprint finish accepts any of the user's attempt ids from the last 4h, so scores can be cherry-picked. Use a server-issued sprint token.
- Make mock finish atomic.
- Keep the mock stopwatch through a reload.
- Add a `sprint_id` on recognition_attempts, so history doesn't depend on activity events.
- Add e2e for `/sprints/stats` and `/flashcards/compare`.
- `npm run build` was never run on this branch; it gets covered at merge.

**Social**
- `reconcileChallengesFor` writes to the DB during the `/challenges` render. Drop it once W5/W6 land.
- Unfriending leaves open challenges.
- A duplicate challenge can be sent in a race.
- ChallengeButton copy says "a solve after now counts", but it really counts after acceptance.
- Streak and week maths is in UTC while the dashboard uses local time (CR-R04).
- Add an e2e challenge round trip through the real attempt flow (the current one inserts attempts directly).

**Content**
- Run `content/validate.ts` in CI.
- A few templates run 40–53 lines.
- The Python RPN template's `int(a / b)` loses precision above ~2^53 (already noted in its pitfalls).

---

## Suggested Stage 2 order

1. Fix F-1 (DB client) and apply the lib/schema CRs in one migration: `isTemplateMature`, bulk SRS reads, CR-502 payload, `accepted_at`, `time_zone`, the milestone unique index.
2. Merge in the planned order. Resolve `CHANGE_REQUESTS.md` by concatenating, and resolve content JSON to feat/content.
3. Wiring: P-1, P-2/W5, W6, W4, S-4, D-1, S-1, S-2, S-3, E-1, E-2.
4. Fix the e2e cleanup helpers, then seed (with the C-2 orphan check) and run QA.
