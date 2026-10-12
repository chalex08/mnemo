# Mnemo contracts

This document describes the stable foundation that the six feature sessions build on. It was written
in Stage 0 and updated in Stage 2 (integration) with the accepted change requests and the
cross-feature hooks; see [`CHANGE_REQUESTS.md`](./CHANGE_REQUESTS.md) for what was accepted or rejected.
**If something you need isn't here, don't edit the foundation — file a change request**
(see [File ownership](#1-file-ownership-rule)).

Contents

1. [File ownership rule](#1-file-ownership-rule)
2. [Route ownership](#2-route-ownership)
3. [Conventions](#3-conventions)
4. [Database schema](#4-database-schema) · `@/db`, `@/db/schema`, `@/types`
5. [Auth & membership](#5-auth--membership) · `@/lib/auth`
6. [Language](#6-language) · `@/lib/language`, `@/lib/use-language`
7. [Settings](#7-settings) · `@/lib/settings`
8. [Spaced repetition](#8-spaced-repetition-srs) · `@/lib/srs`
9. [Study sessions](#9-study-sessions) · `@/lib/sessions`
10. [Activity feed](#10-activity-feed) · `@/lib/activity`
11. [Social helpers](#11-social-helpers) · `@/lib/social`
12. [Shared components](#12-shared-components) · `@/components/shared`
13. [App shell & nav](#13-app-shell--nav)
14. [Content JSON formats & seeding](#14-content-json-formats--seeding)
15. [Testing](#15-testing)
16. [Pattern mastery](#16-pattern-mastery) · `@/lib/mastery`
17. [Cross-feature hooks](#17-cross-feature-hooks) · `@/lib/links`, problem pages, challenges, sprints, mistakes

---

## 1. File ownership rule

After Stage 0, **feature sessions may only create or edit**:

- files inside **their own route folders** (see the table below),
- files inside **`/src/features/<their-feature>/`** (components, queries, server actions, tests),
- nothing under `/content/`: **all content files belong to the content session (Session A)**.

Everything else is foundation: `src/db/schema.ts`, `src/db/index.ts`, the `drizzle/` migrations,
`src/lib/**`, `src/types/**`, `src/components/shared/**`, `src/components/shell/**` (including the nav),
`src/components/ui/**`, auth routes, `src/proxy.ts`, root layout, configs and `package.json`.
**Changes to any of these go in [`/docs/CHANGE_REQUESTS.md`](./CHANGE_REQUESTS.md)** instead of being
edited directly. The integrator applies accepted requests (including new migrations) so parallel
sessions never conflict.

Practical consequences:

- Need a new table/column? Request it. Until it lands, don't work around it with JSON blobs in other tables.
- Need a new npm package? Request it (parallel installs conflict on `package-lock.json`).
- Need a new shadcn component? Request it, or build a local one inside `src/features/<feature>/`.
- Feature-specific DB queries live in `src/features/<feature>/queries.ts` (server-only) and use `db` + the
  schema directly — but anything spaced-repetition goes through `@/lib/srs`, study time through
  `@/lib/sessions`, and feed events through `@/lib/activity`.

## 2. Route ownership

All app routes live in the `src/app/(app)/` route group (authenticated, with the shell).
Every placeholder page has an `// OWNED BY:` comment at the top.

| Feature session | Routes (under `src/app/(app)/`) | Feature folder |
|---|---|---|
| **A. Content** | — | `/content/` (all of it: `patterns.json`, `problems.json`, `flashcards.json`, `recognition.json`, `validate.ts`, `smoke/`) |
| **1. Patterns & drills** | `patterns/`, `patterns/[slug]/`, `drills/` | `src/features/patterns/`, `src/features/drills/` |
| **2. Problems & mistakes** | `problems/`, `problems/[slug]/`, `mistakes/` | `src/features/problems/`, `src/features/mistakes/` |
| **3. Flashcards & recognition** | `flashcards/` | `src/features/flashcards/` |
| **4. Today & dashboard** | `today/`, `dashboard/` | `src/features/review/` (queue, planner), `src/features/dashboard/` |
| **5. Mock & sprints** | `mock/`, `sprints/` | `src/features/mock/`, `src/features/sprints/` |
| **6. Social** | `friends/`, `feed/`, `leaderboard/`, `challenges/`, `u/[username]/` | `src/features/social/` |

Content changes (new patterns, problems, cards) go through the content owner; other features never edit
`/content/*.json`. On a merge conflict in `/content/`, the content branch's version wins.

Stage 0 owns (fully built): `/` (landing), `/login`, `/auth/callback`, `/invite/[token]`, `/invite-only`,
`/onboarding`, `/settings`, `/admin`, `/admin/invites`.

A session may add **sub-routes** under its own folders (e.g. `problems/[slug]/attempt/`). New
**top-level** routes or nav entries need a change request.

## 3. Conventions

- **Next.js 16.** `middleware.ts` is now `src/proxy.ts`. `params`, `searchParams`, `cookies()` and `headers()`
  are async: `const { slug } = await params`. Read `node_modules/next/dist/docs/` when unsure.
  Cache Components is **off**, so pages are ordinary dynamic server components.
- **Mutations are server actions** (`"use server"`). Every action authenticates itself
  (`getCurrentUser()` / `requireAdmin()`), validates input with **zod**, and scopes every query by
  `user.id`. Never trust a `userId` that comes from the client.
- **Members may only modify their own data.** Reading another user's data requires
  `canViewUserData(viewer, owner)`.
- **No RLS.** Authorization lives in server code. Never import `@/db` into client components
  (it's guarded by `server-only`).
- **Language:** every code feature defaults to the global language (`useLanguage()` on the client,
  `getUserSettings(userId).preferredLanguage` on the server) and offers a per-item
  `<LanguageSwitcher variant="item" />`.
- **Study time:** call `startStudySession(kind)` when practice starts and `endStudySession(id)` when it ends.
- **Free tier:** no cron on Vercel, no long-running functions, no paid or keyed APIs. Prefer one query
  with joins over N+1 loops.
- **Toasts:** `import { toast } from "sonner"` (the `<Toaster>` is mounted in the root layout).
- **Mobile:** every page must work at 375px. The shell reserves space for the bottom tab bar.

## 4. Database schema

- `src/db/schema.ts` — the schema (Drizzle). `src/db/index.ts` — `import { db } from "@/db"` (server-only), one
  client per process, reused across hot reloads in dev.
- `src/db/client.ts` — **the one connection setup** (`createSql(url, overrides?)`), also used by the seed
  scripts and the e2e helpers. Defaults for the Supabase transaction pooler: `prepare: false`, `max: 5`,
  `idle_timeout: 20`, `max_lifetime: 1800`, `connect_timeout: 10`, plus an **in-flight limit equal to `max`**:
  postgres-js otherwise pipelines extra queries onto busy connections, and through Supavisor those queries
  never return and the connection wedges (CR-R05). So `Promise.all` over many queries is fine; never build a
  second client or a per-feature semaphore. Don't call `db` (the outer client) inside a `db.transaction`
  callback: use the `tx` argument.
- Migrations live in `drizzle/` and are generated by `npm run db:generate` and applied by `npm run db:migrate`
  (integrator only). drizzle-kit uses `MIGRATION_DATABASE_URL` if set, else `DATABASE_URL`.
- `auth.users` is declared only so that FKs can reference it; drizzle-kit never migrates the `auth` schema.

### Tables

| Group | Table | Notes |
|---|---|---|
| Membership | `profiles` | PK `user_id` → `auth.users.id` (cascade). `username` unique, `is_admin`, `invited_by`, `onboarded`, `last_active_at`. |
| | `invites` | `token` unique, `note`, `email` lock, `expires_at`, `used_by`/`used_at`, `revoked`. |
| Social | `friendships` | One row per **unordered** pair (unique index on `least/greatest`), `status` pending/accepted/declined, no self-friendship. |
| | `activity_events` | `type` (enum), `payload` jsonb typed by `ActivityPayloads`. Partial unique indexes make `streak_milestone` (per days), `template_mastered` (per pattern + language) and `pattern_mastered` (per pattern) once-only. |
| | `activity_reactions` | unique `(event_id, user_id, emoji)`; emoji ∈ `REACTION_EMOJIS`. |
| | `challenges` | from → to, `problem_id`, `language` (null = either), `status`, `accepted_at` (set on accept), `completed_attempt_id`. |
| Settings | `user_settings` | PK `user_id`; created lazily by `getUserSettings()`. `time_zone` (IANA, default `UTC`). |
| Content (global seed) | `patterns` | `slug` unique, templates per language, triggers/pitfalls jsonb `string[]`. |
| | `problems` | `slug` unique, `difficulty`, `lists` jsonb `string[]`, original `summary`. |
| | `problem_patterns` | M:N, PK `(problem_id, pattern_id)`. |
| | `flashcards` | `deck` trigger/syntax/complexity; `language` only for syntax cards; `created_by` null = seeded, else **private to creator**. |
| | `recognition_items` | `answer_pattern_id`, data structure, complexity, optional `problem_id`. |
| Practice (per user) | `attempts` | problem × language, `outcome`, `code`, `key_insight`, `is_mock`. |
| | `mistakes` | category enum, optional attempt/pattern/language. |
| | `template_drills` | pattern × language, `rating` perfect/minor_slip/forgot. |
| | `user_templates` | the user's own template, `(user_id, pattern_id, language)` UNIQUE; replaces the reference for that user. |
| | `recognition_attempts` | chosen pattern/complexity, `correct`, `response_ms`. |
| | `mock_sessions` | `problem_ids` jsonb `string[]`, `results` jsonb `MockResult[]`. |
| SRS (via `@/lib/srs` only) | `review_items` | `(user_id, item_type, ref_id, language)` UNIQUE NULLS NOT DISTINCT; FSRS card fields; check: language set ⇔ type is template/problem. |
| | `review_logs` | rating, `reviewed_at`, `duration_ms`. |
| Time | `study_sessions` | `kind` review/new_problem/drill/sprint/mock/learning, `minutes`. |

Every per-user table references `profiles.user_id` **ON DELETE CASCADE**, so removing a member removes their data.

### Types — `@/types` (type-only; safe in client code)

```ts
import type { Profile, Pattern, Problem, Attempt, ReviewItem, NewAttempt, Language } from "@/types";
```

- Row types (`$inferSelect`): `Profile Invite Friendship ActivityEvent ActivityReaction Challenge UserSettings
  Pattern Problem ProblemPattern Flashcard RecognitionItem Attempt Mistake TemplateDrill RecognitionAttempt
  MockSession ReviewItem ReviewLog StudySession`. Insert types: `NewProfile`, `NewAttempt`, … (one per table).
- Enum unions: `AttemptOutcome DrillRating FlashcardDeck ReviewItemType ReviewRating StudySessionKind
  MistakeCategory Difficulty ActivityType FriendshipStatus ChallengeStatus ReactionEmoji`.
- Re-exports: `Language`, `LanguageInfo`, `MockResult`.

Example feature query:

```ts
// src/features/problems/queries.ts
import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { attempts, problems } from "@/db/schema";

export async function getMyAttempts(userId: string, problemId: string) {
  return db
    .select()
    .from(attempts)
    .where(and(eq(attempts.userId, userId), eq(attempts.problemId, problemId)))
    .orderBy(desc(attempts.startedAt));
}
```

## 5. Auth & membership

`@/lib/auth` — server-only. **Every page, server action and data loader uses these helpers.**

```ts
type CurrentUser = { id: string; email: string | null; isAdmin: boolean; profile: Profile };

isAdminEmail(email)      // checks ADMIN_EMAILS (comma-separated, trimmed, case-insensitive) — the source of truth for admin
getSessionUser()         // verified Supabase user or null; never redirects
getCurrentUser()         // cached per request. No session/profile → redirect('/login'); not onboarded → redirect('/onboarding').
                         // Also bumps profiles.last_active_at (at most every 15 min) and syncs is_admin.
getCurrentUserOrNull()   // same, but returns null instead of redirecting
requireAdmin()           // getCurrentUser(), then notFound() for non-admins
```

In a page:

```tsx
// src/app/(app)/problems/page.tsx
import { getCurrentUser } from "@/lib/auth";
import { getUserSettings } from "@/lib/settings";

export default async function ProblemsPage() {
  const user = await getCurrentUser();
  const settings = await getUserSettings(user.id);
  return <ProblemList userId={user.id} language={settings.preferredLanguage} />;
}
```

In a server action — **always authenticate inside the action**:

```ts
// src/features/mistakes/actions.ts
"use server";
import { z } from "zod";
import { db } from "@/db";
import { mistakes } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";

const input = z.object({ category: z.enum(["off_by_one", "edge_case", /* … */ "other"]), note: z.string().max(2000) });

export async function logMistakeAction(raw: unknown) {
  const user = await getCurrentUser();
  const data = input.parse(raw);
  await db.insert(mistakes).values({ ...data, userId: user.id });   // always user.id from the session
}
```

Client-callable actions (`@/lib/auth/actions`): `signOutAction()`, `signInWithGitHubAction(formData?)`,
`signInWithEmailAction(formData)`, `checkUsernameAvailableAction(username)`.
Shared validation (`@/lib/auth/validation`, client+server): `validateUsername`, `RESERVED_USERNAMES`,
`onboardingSchema`, `profileSettingsSchema`, `preferencesSchema`.

### Invite flow

1. An admin creates an invite at `/admin/invites` (note, optional email lock, expiry 1–90 days, default 14).
   The link is `${NEXT_PUBLIC_SITE_URL}/invite/<token>`, where the token is 24 random bytes in base64url.
2. `/invite/<token>` (public) validates it: it must exist and not be used, revoked or expired. If it's valid, "Continue to sign in" sets an httpOnly
   `mnemo_invite` cookie (30 min) and goes to `/login`. If not, it shows *"This invite isn't valid — ask whoever invited you for a new one"*.
3. The visitor signs in with GitHub or a magic link, which lands on `/auth/callback`:
   - An **existing profile** syncs `is_admin`, then continues to `next`, `/today`, or `/onboarding` if not onboarded.
   - An **admin email or a valid invite cookie** (with the email lock enforced here) runs one transaction: create the profile (temporary
     username, provider name and avatar, `invited_by`, `onboarded=false`), create default settings, and mark the invite used
     (`used_by`, `used_at`; single-use even under races). It then clears the cookie and goes to `/onboarding`.
   - **Anyone else** is signed out and sent to `/invite-only` (with `?reason=…` if a bad invite was present).
4. `/onboarding` asks for a username (live availability check), display name, bio and language. It sets `onboarded=true`, records a
   `joined` activity and goes to `/today`.
5. Removing a member (on `/admin`) deletes their profile, and all of their data cascades. Their Supabase auth user remains, but they're
   signed out on their next request and need a new invite to come back.

### Proxy (`src/proxy.ts`)

The proxy is optimistic only: pages and actions still call the helpers above.

- It refreshes the Supabase session cookie on every matched request.
- **Public routes:** `/`, `/login`, `/invite/*`, `/invite-only`, `/auth/*`. Static assets aren't matched.
- Signed out on a private path → `/login?next=<path>`.
- Signed in without a profile → sign out → `/invite-only`.
- Not onboarded → `/onboarding`.
- Onboarded on `/`, `/login` or `/onboarding` → `/today`.

## 6. Language

`@/lib/language` (server and client safe):

```ts
type Language = "cpp" | "python" | "python2";
LANGUAGES: Record<Language, { id; displayName; monacoId; extension; tabSize }>
// cpp:     { displayName: "C++",      monacoId: "cpp",    extension: "cpp", tabSize: 2 }
// python:  { displayName: "Python 3", monacoId: "python", extension: "py",  tabSize: 4 }
// python2: { displayName: "Python 2", monacoId: "python", extension: "py",  tabSize: 4 }
LANGUAGE_IDS: readonly ["cpp", "python", "python2"]   // display order
isLanguage(value): value is Language
isPythonLanguage(language): boolean                    // python or python2 (shared tokenizer / editor mode)
byLanguage(fn): Record<Language, T>                    // one entry per language
```

Python 3 and Python 2 are **separate languages**: separate templates, syntax cards, review items, mastery and
stats. The id `"python"` means Python 3 (it predates Python 2 support, so existing rows keep their meaning).
Code must not assume exactly two languages: iterate `LANGUAGE_IDS` / use `byLanguage` instead of writing
`{ cpp, python }` literals. Where the UI offers "both" (queues, study, session builder) it means every language.

`@/lib/use-language` (client only) — the global language toggle, persisted in `user_settings.preferred_language`
so it follows the user across devices:

```tsx
"use client";
import { useLanguage } from "@/lib/use-language";
import { LanguageSwitcher, CodeEditor } from "@/components/shared";

export function TemplateEditor({ templates }: { templates: Record<Language, string> }) {
  const { language: globalLanguage } = useLanguage();           // { language, info, setLanguage, isPending }
  const [language, setLanguage] = useState(globalLanguage);     // per-item override
  return (
    <>
      <LanguageSwitcher variant="item" value={language} onChange={setLanguage} />
      <CodeEditor language={language} value={templates[language]} readOnly />
    </>
  );
}
```

`useLanguage()` only works inside the `(app)` route group, where the shell mounts `LanguageProvider`.
On the server, use `(await getUserSettings(user.id)).preferredLanguage`.

## 7. Settings

```ts
import { getUserSettings, updateUserSettings, DEFAULT_SETTINGS } from "@/lib/settings";   // server-only

const settings = await getUserSettings(user.id);   // inserts defaults on first call
// { userId, preferredLanguage: "cpp", weeklyHoursTarget: 7, newFlashcardsPerDay: 20,
//   problemTimerMinutes: 15, shareSolutionsWithFriends: true, timeZone: "UTC" }

await updateUserSettings(user.id, { problemTimerMinutes: 20 });  // zod-validated; throws ZodError if invalid
```

Bounds: `weeklyHoursTarget` 0–80, `newFlashcardsPerDay` 0–200, `problemTimerMinutes` 1–180 (integers).
Client actions (`@/lib/settings/actions`): `setPreferredLanguageAction(language)` (the global toggle) and
`setTimeZoneAction(timeZone)` (called by the shell's `TimeZoneSync`, which keeps `timeZone` equal to the
browser's zone). **Local days** ("today", streaks, weekly totals, the daily new-card cap) use
`settings.timeZone`; `getRequestTimeZone()` from `src/features/review/timezone.ts` returns it for the
signed-in user. `isValidTimeZone(tz)` is exported from `@/lib/settings`.

**Feature expectations:** the problem timer defaults to `problemTimerMinutes`, new flashcards per day are capped by
`newFlashcardsPerDay`, and other users' attempt code is shown only if the owner has `shareSolutionsWithFriends`
**and** `canViewUserData` returns true.

## 8. Spaced repetition (SRS)

`@/lib/srs` (server-only) is the **only** way any feature touches spaced repetition. Pure helpers
(client-safe) live in `@/lib/srs/core`. It uses ts-fsrs with its default parameters.

| `itemType` | `refId` | `language` |
|---|---|---|
| `template` | `patterns.id` | **required** — each language (C++, Python 3, Python 2) is scheduled independently |
| `problem` | `problems.id` | **required** |
| `flashcard` | `flashcards.id` | **must be omitted** |
| `recognition` | `recognition_items.id` | **must be omitted** |

This is enforced by TypeScript overloads, at runtime (throws), and by a DB check constraint.

```ts
ensureReviewItem(userId, itemType, refId, language?): Promise<ReviewItem>
// Idempotent; a new card is due immediately. Throws if the ref doesn't exist or is another user's private flashcard.

getReviewItem(userId, itemType, refId, language?): Promise<ReviewItem | null>   // never creates

recordReview(userId, itemType, refId, rating: "again" | "hard" | "good" | "easy", durationMs, language?)
  : Promise<{ item: ReviewItem; log: ReviewLog }>
// One transaction: ensure the item, apply FSRS, update the card, insert into review_logs.

getDueItems(userId, opts?: { limit?: number /* default 200, max 1000 */; types?: ReviewItemType[]; language?: Language })
  : Promise<ReviewItem[]>   // due <= now, oldest due first

getReviewStats(userId, language?, opts?: { timeZone?: string /* IANA, default "UTC" */ })
  : Promise<{ dueNow; dueToday; total;
              byType: Record<ReviewItemType, { total; due }>;
              byState: { new; learning; review; relearning };
              reviewedToday }>

// Rating mapping helpers
drillRatingToFsrs("perfect") === "good";   drillRatingToFsrs("minor_slip") === "hard";   drillRatingToFsrs("forgot") === "again";
outcomeToFsrs("solved_clean") === "good";  outcomeToFsrs("solved_hints") === "hard";
outcomeToFsrs("read_solution") === "again"; outcomeToFsrs("failed") === "again";
```

**Language filtering** (for `getDueItems` and `getReviewStats` when `language` is given): template and problem items in that
language, plus every language-neutral item (recognition, and flashcards with a null language), plus only the syntax
flashcards for that language. Flashcards that are private to another user, or deleted, are always excluded.

Typical uses:

```ts
// After a problem attempt (feature 2)
await recordReview(user.id, "problem", problem.id, outcomeToFsrs(attempt.outcome), durationMs, attempt.language);

// After a template drill (feature 1)
await recordReview(user.id, "template", pattern.id, drillRatingToFsrs(rating), durationMs, language);

// Flashcard review (feature 3) — no language
await recordReview(user.id, "flashcard", card.id, "good", durationMs);

// Today queue (feature 4)
const due = await getDueItems(user.id, { language: settings.preferredLanguage, limit: 50 });
const stats = await getReviewStats(user.id, settings.preferredLanguage);
```

To show interval hints on `RatingButtons`, compute a preview with `applyRating` and `rowToCard` from `@/lib/srs/core`.

**Template maturity (one definition).** `isTemplateMature(item)` from `@/lib/srs/core` (also re-exported by
`@/lib/srs`): FSRS state Review and `scheduledDays >= TEMPLATE_MATURE_INTERVAL_DAYS` (21). It decides a
template card's "Mastered" pill and the `template_mastered` event. Whether a whole pattern is mastered is
the broader score in [§16](#16-pattern-mastery).

**Bulk reads** (read-only, never create items; same language and flashcard-visibility rules as `getDueItems`):

```ts
getReviewItems(userId | userIds[], opts?: { types?; language?; refIds? }): Promise<ReviewItem[]>
getItemsReviewedSince(userId, since, opts?: { types?; language? }): Promise<(ReviewItem & { lastReviewedAt: Date })[]>
countNewFlashcardsIntroducedSince(userId, since): Promise<number>
getDueCountsByLocalDate(userId, { timeZone, until, language? }): Promise<{ date: string; count: number }[]>
reviewLocalDatesQuery(userId, timeZone, since)        // query builder: distinct local review dates, for UNIONs
getUserIdsWithMatureTemplate(userIds, patternId): Promise<{ userId; language }[]>
countMatureTemplates(userId): Promise<Record<Language, number>>
deleteReviewItem(userId, itemType, refId, language?): Promise<boolean>   // e.g. when a custom card is deleted
```

Features must not copy lib's visibility filter or query `review_items` for scheduling data; add a lib
function instead. (Remaining exception: the flashcard deck queries join `review_items` read-only for
"new/due" counts.)

## 9. Study sessions

`@/lib/sessions` is a `"use server"` module, so it can be called directly from client components. It authenticates via
`getCurrentUser()` and bumps `profiles.last_active_at`.

```ts
startStudySession(kind: "review" | "new_problem" | "drill" | "sprint" | "mock" | "learning")
  : Promise<{ id: string; startedAt: Date }>
endStudySession(id: string): Promise<StudySession>   // sets ended_at + rounded minutes; idempotent; own sessions only; capped at 4h
```

```tsx
"use client";
import { startStudySession, endStudySession } from "@/lib/sessions";

useEffect(() => {
  let id: string | undefined;
  startStudySession("drill").then((s) => (id = s.id));
  return () => { if (id) void endStudySession(id); };
}, []);
// Prefer calling endStudySession explicitly when the user finishes (e.g. on submit).
// Unmount/tab-close cleanup is best effort.
```

DB-injected helpers for tests and seeds live in `@/lib/sessions/core`: `startStudySessionFor(db, userId, kind)`,
`endStudySessionFor(db, userId, id)`, `touchLastActive(db, userId)`, `sessionMinutes(start, end)`.

## 10. Activity feed

`@/lib/activity` (server-only). Feature sessions **post** events, and the social session **renders** them.

```ts
recordActivity<T extends ActivityType>(userId, type: T, payload: ActivityPayloads[T]): Promise<TypedActivityEvent>

getActivityFeed(viewerId, opts?: { limit?: number /* 30, max 100 */; before?: Date; userIds?: string[] }): Promise<FeedItem[]>
// The viewer's and accepted friends' events, newest first. Paginate with before = last item's createdAt.
// FeedItem = TypedActivityEvent & { author: { userId, username, displayName, avatarUrl };
//                                   reactions: Record<ReactionEmoji, number>; viewerReactions: ReactionEmoji[] }

toggleReaction(userId, eventId, emoji): Promise<{ reacted: boolean; count: number }>  // checks canViewUserData
REACTION_EMOJIS   // ["🔥", "👏", "🧠", "💪", "😂"]
```

### Payload shape per event type (`ActivityPayloads`)

| Type | Posted by | Payload |
|---|---|---|
| `problem_solved` | Problems (first solve) | `{ attemptId, problemId, slug, title, language, outcome, durationSeconds }` |
| `problem_redo` | Problems (a later **solve** in a language already attempted; failed/read-solution attempts post nothing) | same as `problem_solved` |
| `template_mastered` | Patterns/drills | `{ patternId, slug, name, language }` |
| `drill_completed` | Patterns/drills | `{ drillId, patternId, slug, name, language, rating, durationSeconds }` |
| `mock_completed` | Mock | `{ mockSessionId, language, problemCount, solvedCount, durationMinutes }` |
| `sprint_completed` | Sprints | `{ name, problemsSolved, minutes, language: null, kind: "recognition", total, avgResponseMs, firstAttemptId }` — `problemsSolved` = correct out of `total`; sprints are language-neutral |
| `streak_milestone` | Today/dashboard | `{ days }` |
| `pattern_mastered` | `postPatternMasteredEvents` in `@/lib/mastery` (after drills, problem attempts, mock finishes, sprints) | `{ patternId, slug, name }` |
| `challenge_sent` | Social | `{ challengeId, toUserId, problemId, slug, title, language: Language \| null }` |
| `challenge_completed` | Social / Problems | `{ challengeId, fromUserId, problemId, slug, title, language, outcome, attemptId }` |
| `joined` | Stage 0 onboarding | `{ invitedBy: string \| null }` |

```ts
await recordActivity(user.id, "problem_solved", {
  attemptId: attempt.id, problemId: problem.id, slug: problem.slug, title: problem.title,
  language: attempt.language, outcome: attempt.outcome, durationSeconds: attempt.durationSeconds,
});
```

Keep the feed meaningful: post only the events above (no events per review), and post at most one `drill_completed`
per pattern and language per day.

Once-only events go through `recordActivityOnce(userId, type, payload)` (types `streak_milestone`,
`template_mastered`, `pattern_mastered`): it relies on the unique indexes, so concurrent calls can't double-post,
and returns `null` when the event already existed.

## 11. Social helpers

`@/lib/social` (server-only). Feature sessions don't build social UI, but they **must** use `canViewUserData` whenever
they show another user's data.

```ts
areFriends(a, b): Promise<boolean>                    // accepted only, either direction; false when a === b
getFriendIds(userId): Promise<string[]>
canViewUserData(viewerId, ownerId): Promise<boolean>  // same user, or accepted friends
```

```ts
if (!(await canViewUserData(viewer.id, owner.userId))) notFound();
```

## 12. Shared components

`import { … } from "@/components/shared"`. Components marked **server-safe** can render inside server components.
The rest are client components, which a server component can still render with serialisable props.

| Component | Props | Notes |
|---|---|---|
| `PageHeader` | `title, description?, actions?, className?` | Server-safe. Renders the page `<h1>`; actions stack on mobile. |
| `EmptyState` | `icon?: LucideIcon, title, description?, action?, className?` | Server-safe. Pass the icon *component*, not an element. |
| `PatternBadge` | `name, slug?, href?, className?` | Server-safe. Links to `href` or `/patterns/[slug]`. |
| `DifficultyBadge` | `difficulty: Difficulty, className?` | Server-safe. Green / amber / red. |
| `LanguageBadge` | `language: Language, className?` | Server-safe. |
| `UserAvatar` | `displayName, avatarUrl?, size?: "xs"\|"sm"\|"md"\|"lg"\|"xl", className?` | Server-safe. Falls back to initials on a colour derived from the name. |
| `UserLink` | `username, displayName, avatarUrl?, size?, showUsername?, className?` | Server-safe. Avatar plus name, linking to `/u/[username]`. |
| `LanguageSwitcher` | `variant?: "global"` · or `variant: "item", value, onChange` · `size?, className?` | `global` is bound to `useLanguage()` and persists; `item` is controlled. |
| `RatingButtons` | `variant?: "fsrs", onRate(r: ReviewRating)` · or `variant: "drill", onRate(r: DrillRating)` · `intervals?, disabled?, hotkeys?` | Hotkeys: 1–4 (fsrs) or 1–3 (drill); ignored while typing in an input or Monaco. |
| `Timer` | `mode?: "countdown"\|"stopwatch", durationSeconds?, autoStart?, onExpire?, onTick?, compact?, hideControls?` | Turns warning colour in the last 60s. Change `key` to restart. |
| `useTimer` | `{ mode?, durationSeconds?, autoStart?, onExpire?, onTick? }` | Headless; returns `{ elapsedSeconds, remainingSeconds, isRunning, isExpired, start, pause, toggle, reset, … }`. Date-based, so it doesn't drift. |
| `formatDuration(s)` | — | Server-safe. `m:ss` or `h:mm:ss`. |
| `CodeEditor` | `language, value, onChange?, readOnly?, height?, className?, options?, ariaLabel?` | Lazy-loaded Monaco, client-only, with a skeleton. Tab size from `LANGUAGES` (Python 4). Theme follows the app. |
| `CodeDiff` | `original, modified, language, height?, sideBySide?, className?, options?` | Read-only diff. Inline below 768px wide. |
| `useMediaQuery(q)` | — | Returns `false` during SSR. |

```tsx
<PageHeader title="Patterns" description="The core LeetCode patterns" actions={<LanguageSwitcher size="sm" />} />
<EmptyState icon={InboxIcon} title="Nothing due" description="Come back tomorrow." />
<PatternBadge name="Sliding window" slug="sliding-window" />  <DifficultyBadge difficulty="medium" />
<RatingButtons onRate={submit} intervals={{ again: "1m", hard: "6m", good: "1d", easy: "4d" }} hotkeys />
<RatingButtons variant="drill" onRate={saveDrill} />
<Timer durationSeconds={settings.problemTimerMinutes * 60} autoStart onExpire={() => toast("Time!")} />
<CodeEditor language={language} value={code} onChange={setCode} height={420} />
<CodeDiff original={pattern.templatePython} modified={attempt} language="python" />
<UserLink username={p.username} displayName={p.displayName} avatarUrl={p.avatarUrl} />
```

The shadcn/ui primitives are in `@/components/ui/*`: alert, alert-dialog, avatar, badge, button, card, dialog, dropdown-menu, input,
label, scroll-area, select, separator, sheet, skeleton, sonner, switch, table, tabs, textarea, tooltip.
The theme is dark by default, with a light toggle. Extra colour tokens beyond shadcn: `success`, `warning` (and their `-foreground` variants).

## 13. App shell & nav

- `src/app/(app)/layout.tsx` calls `getCurrentUser()` and `getUserSettings()`, then renders `LanguageProvider` and `AppShell`.
  Every route in the `(app)` group is therefore authenticated and gets the shell.
- `src/components/shell/nav.ts` is the **single source of truth** for navigation. `NAV_GROUPS` contains:
  - Practice: Today, Patterns, Drills, Problems, Sprints, Flashcards, Mock, Mistakes
  - Progress: Dashboard
  - Social: Feed, Friends, Leaderboard, Challenges
  Items flagged `mobilePrimary` (Today, Patterns, Drills, Feed) appear in the mobile bottom bar; the rest are under "More".
  Changing the nav needs a change request.
- **Desktop:** a sidebar with the logo, global language switcher, grouped nav, user menu and theme toggle.
  **Mobile:** a top bar with the language switcher, theme toggle and avatar menu, plus a bottom tab bar and a "More" sheet.
- **User menu:** Profile (`/u/[username]`), Settings, Admin (admins only), Sign out.
- `src/app/(app)/loading.tsx` renders a page skeleton; features may add their own `loading.tsx` inside their routes.

## 14. Content JSON formats & seeding

`/content/*.json` files are JSON arrays. Each one is validated by the zod schemas in `src/db/seed/content-schema.ts`.
Errors name the file and path, and the checks cover duplicate slugs/keys, unknown pattern/problem references,
the syntax-language rule, and unknown keys.
`npm run db:seed` upserts everything idempotently in one transaction and never deletes rows:

- patterns and problems by `slug`;
- `problem_patterns` replaced for each seeded problem;
- flashcards and recognition items by an id derived from `key` (UUID v5). **Never change a `key`**: a changed key creates a new row.

**Problem summaries must be short ORIGINAL paraphrases — never the LeetCode statement.**

```jsonc
// content/patterns.json  (required: slug, name, category, orderIndex, summary)
{ "slug": "two-pointers", "name": "Two Pointers", "category": "Arrays & Strings", "orderIndex": 10,
  "summary": "…", "triggers": ["sorted array", "pair with target sum"],
  "templateCpp": "…", "templatePython": "…", "templatePython2": "…", "timeComplexity": "O(n)", "spaceComplexity": "O(1)",
  "pitfallsCommon": ["…"], "pitfallsCpp": ["…"], "pitfallsPython": ["…"], "pitfallsPython2": ["…"], "notesMd": "…" }
// templatePython / pitfallsPython are Python 3; templatePython2 / pitfallsPython2 are Python 2.7.
// `TEMPLATE_FIELD` / `PITFALLS_FIELD` / `templatesOf` / `pitfallsOf` in src/features/patterns/language-fields.ts map languages to columns.

// content/problems.json  (patterns = pattern slugs)
{ "slug": "two-sum-ii-input-array-is-sorted", "title": "Two Sum II - Input Array Is Sorted",
  "url": "https://leetcode.com/problems/two-sum-ii-input-array-is-sorted/", "difficulty": "medium",
  "lists": ["neetcode150"], "summary": "…original paraphrase (≤600 chars)…", "patterns": ["two-pointers"] }

// content/flashcards.json  (language required for deck "syntax", forbidden otherwise; pattern = optional slug)
{ "key": "syntax-cpp-sort-descending", "deck": "syntax", "language": "cpp", "front": "…", "back": "…" }
// Cross-language pair: same <pair>, one card per language (content/validate.ts checks all three exist).
{ "key": "syntax.heap-min.cpp", "deck": "syntax", "language": "cpp", "front": "…", "back": "…" }
{ "key": "syntax.heap-min.python", "deck": "syntax", "language": "python", "front": "…", "back": "…" }
{ "key": "syntax.heap-min.python2", "deck": "syntax", "language": "python2", "front": "…", "back": "…" }
{ "key": "trigger-sorted-pair-sum", "deck": "trigger", "front": "…", "back": "…", "pattern": "two-pointers" }

// content/recognition.json  (pattern = slug, problem = optional slug)
{ "key": "recog-sorted-pair-target", "summary": "…", "pattern": "two-pointers",
  "dataStructure": "Array", "complexity": "O(n) time, O(1) space", "problem": "two-sum-ii-input-array-is-sorted" }
```

**Syntax pairs:** the key convention `syntax.<pair>.<cpp|python|python2>` is the source of truth for
cross-language pairs (no column; CR-002 was deferred). `parseSyntaxKey` in `src/features/flashcards/pairing.ts` reads it
(and still accepts the older `syntax-<lang>-<concept>` form); the compare view shows every concept that exists in at least two languages.
After `db:seed` the content has 39 three-language pairs. `npx tsx content/validate.ts` checks the content files.

The demo seed exists for testing social features on a **dev** database and must **never run in production**.

| Command | What it does |
|---|---|
| `npm run db:seed:demo -- --allow-demo` | Seeds a dev database (idempotent). The `--allow-demo` flag is required on every run |
| `npm run db:unseed:demo` | Removes the demo users, the test profiles, and everything they created (same as `db:seed:demo -- --remove`) |

`NODE_ENV=production` (or `VERCEL_ENV=production`) always refuses, with or without the flag. Run `db:seed`
first. The demo seed creates:

- `demo_ada` (C++) and `demo_grace` (Python 3): fake users (no login), with attempts, drills, review items, study sessions
  and feed events.
- `test_admin` (C++) and `test_member` (Python 3): onboarded profiles for the password test accounts
  (`TEST_ADMIN_EMAIL` / `TEST_MEMBER_EMAIL`, see [Testing](#15-testing)), with a lighter history. Their auth users are
  looked up by email in `auth.users`; they must already exist. They're skipped if the variables are unset.

Seeded users are accepted friends with **each other only** and are never befriended with real profiles.
`db:unseed:demo` deletes the demo auth users, the test profiles, and the invites they created. Everything else cascades:
attempts, activity, reactions, friendships, challenges and so on. Real users' rows aren't touched, and the test
accounts' Supabase auth users (and passwords) are kept, so re-running `db:seed:demo` restores them.

## 15. Testing

- **Unit tests:** `npm test` (Vitest). Name files `*.test.ts` next to the code, e.g. `src/features/<feature>/x.test.ts`.
- **DB-backed tests** run against an in-memory PGlite database built from the real migrations:

  ```ts
  import { vi, beforeEach, it, expect } from "vitest";
  vi.mock("@/db", async () => (await import("@/test/db")).createDbModule());
  import { db } from "@/db";                       // the mocked PGlite db
  import { resetDb, createTestUser, createTestPattern } from "@/test/db";

  beforeEach(() => resetDb(db));
  it("does a thing", async () => {
    const user = await createTestUser(db);         // auth user + onboarded profile
    const pattern = await createTestPattern(db);
    // …
  });
  ```

  Helpers (all take `db` first): `resetDb`, `createTestUser(db, overrides?)`, `makeFriends(db, a, b, status?)`,
  `createTestPattern(db, slug?)`, `createTestProblem(db, slug?)`. `createTestDb()` returns a standalone database.
- **E2E:** `npm run test:e2e` (Playwright, specs in `e2e/`) needs a running app with real env. See [`e2e/README.md`](../e2e/README.md).
  - **Port:** Playwright starts `npm run dev -- --port $PORT` and tests `http://localhost:$PORT`. `PORT` defaults to
    3000; set it in the shell or `.env.local` when 3000 is taken (`PORT=3100 npm run test:e2e`). If something is already
    listening on that port, it's reused. `PLAYWRIGHT_BASE_URL` overrides all of this, but `loginAs` won't work against
    a production build.
  - **Signing in — always use `loginAs`; never automate GitHub OAuth or magic links:**

    ```ts
    import { expect, test } from "@playwright/test";
    import { loginAs } from "../tests/helpers/auth";

    test("member sees the problems list", async ({ page }) => {
      await loginAs(page, "member");     // or "admin"; ends on /today, signed in
      await page.goto("/problems");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    });
    ```

    `loginAs(page, role)` (`tests/helpers/auth.ts`) POSTs the credentials to `/auth/password`. That route calls Supabase
    `signInWithPassword` and sets the session cookies on the page's browser context, then the helper opens `/today`.
    For two users at once, use two contexts (`browser.newContext()`), each with its own `loginAs`.
  - **Accounts:** two Supabase auth users created by hand with passwords. Their credentials live only in `.env.local` as
    `TEST_ADMIN_EMAIL`, `TEST_ADMIN_PASSWORD`, `TEST_MEMBER_EMAIL` and `TEST_MEMBER_PASSWORD`; never print or commit
    them. `TEST_ADMIN_EMAIL` must also be in `ADMIN_EMAILS`. Run `npm run db:seed:demo` once to give them profiles
    (`test_admin`, `test_member`), make them friends and add sample activity. Tests share these accounts and run in
    parallel, so don't assume an empty account: assert on what your test created, and make writes unique (e.g. a
    timestamp in a name).
  - **Production guard:** password sign-in is not in the login UI at all, and `/auth/password` returns 404 whenever
    `NODE_ENV === "production"` (every `next build`, including Vercel). Don't add a password form or another bypass.
  - The admin pages call `notFound()` after `(app)/loading.tsx` has already streamed a 200, so a 404 page still has
    status 200. Assert on visible content, not `response.status()`.
  - **Cleanup:** delete only rows your test created, identified by captured ids (or a unique marker in the data),
    never "everything of this kind since the test started": the chromium and mobile projects and the other specs
    run in parallel against the same accounts. Use `captureStudySessions(page)` from `e2e/helpers/study-sessions.ts`
    to collect the study sessions a page starts. Give specs that write review items their own pattern/problem, and
    let the two projects use different languages. Build any DB client with `createSql` from `src/db/client.ts`.
- **DB burst test:** `src/db/client.test.ts` fires repeated bursts of concurrent queries and transactions at the real
  database when `DATABASE_URL` is set (it is skipped in CI) and fails if anything hangs.
- **CI** runs typecheck, lint, unit tests and build on every push and PR. Keep all four green.

## 16. Pattern mastery

`@/lib/mastery` (server-only; the pure formula and types are in `@/lib/mastery/core`, client-safe) is the **one**
definition of pattern mastery. /patterns, /dashboard, profiles, the leaderboard, the session planner and the
`pattern_mastered` event all use it.

For pattern *p* and language *L*, three components in [0, 1]:

- **Template T** — the user's template card for (*p*, *L*): 0 without a reviewed card; 1 when `isTemplateMature`;
  otherwise `min(1, stability / 21)`, halved while relearning.
- **Problems P** — latest attempt per linked problem in *L* (mock or not), scored solved_clean 1, solved_hints 0.6,
  read_solution 0.2, failed 0; `P = min(1, sum / min(3, linked problems))`.
- **Recognition R** (language-neutral) — last 20 recognition attempts on *p*: `correct / max(attempts, 5)`.

`score = round(100 × (0.4 T + 0.4 P + 0.2 R))`. **A pattern is mastered at `score >= 80`**
(`MASTERED_THRESHOLD`): e.g. a mature template plus three clean solves. The **combined** view is the user's best
language for that pattern, so "patterns mastered" with no language means mastered in at least one language.

```ts
import { computeMasteryByView, computeMasteryByViewForUsers, countMastered } from "@/lib/mastery";
const byView = await computeMasteryByView(user.id);              // { cpp, python, python2, combined }: PatternMastery[]
countMastered(byView.combined);
const many = await computeMasteryByViewForUsers(friendIds);      // Map<userId, MasteryByView>, 5 queries total
await postPatternMasteredEvents(user.id, patternIds);            // posts pattern_mastered once per newly mastered pattern
```

`PatternMastery = { patternId, slug, name, category, orderIndex, score, level: 0–4, mastered, components, started }`.
These helpers don't check permissions: check `canViewUserData` before computing someone else's mastery.

## 17. Cross-feature hooks

**Problem page links.** Every link to a problem goes through `problemHref(slug, { language?, challengeId?, from? })`
from `@/lib/links`. `/problems/[slug]` reads:

- `?language=cpp|python|python2` — the attempt starts in that language (otherwise it follows the global language);
- `?challenge=<id>` — shows a banner for that challenge if it is addressed to the viewer (pending ones can be
  accepted from the banner); an open challenge with a required language also sets the attempt language;
- `?from=today` — shows "Back to Today".

The page also shows `<ChallengeButton problemId />` (`src/features/social/components/challenge-button.tsx`).
Friends' solutions are only loaded after the viewer's own first attempt on the problem.

**Challenge completion.** `completeChallengesForAttempt(attemptId)` in `src/features/social/challenges.ts` is the only
completion path. A challenge completes when its recipient saves a solved_clean/solved_hints attempt, in the
challenge's language if one was set, that started at or after `accepted_at`. Callers: the problem attempt action
(right after the attempt is saved) and `finishMockAction` (once per mock attempt, after the finish commits).

**Mistake stats.** `getMistakeStats(userId, now?)` in `src/features/mistakes/stats.ts` →
`{ total, last30Days, byCategory: CategoryStat[], byPattern: PatternStat[], topFailureModes, weekly }`. The dashboard
panel adapts it (`src/features/dashboard/mistake-stats.ts`).

**Sprints.** `getSprintStats(userId)` and `getConfusionPairs(userId, { limit? })` in `src/features/sprints/stats.ts`
(profiles show the sprint panel behind `canViewUserData`). **Ranking rule** (`compareSprints` /
`getBestSprintsForUsers`): only sprints with at least 10 answered items count; higher accuracy wins, then the longer
sprint, then the earlier one. The leaderboard, the friends' best list and the personal best all use it. Sprints are
language-neutral: no language label or filter anywhere.

**Own templates.** A user can replace a pattern's reference template with their own, per language, on the pattern
page ("Use my own template" / "Edit my template" / "Reset to reference"). Every template feature uses the
**effective** template: theirs where it exists, otherwise the reference. Don't read `patterns.template_*` directly
for a user-facing template feature; combine it with `getCustomTemplates(userId, patternIds?)`
(`src/features/patterns/user-templates.ts`, server-only) via `effectiveTemplates(reference, custom)` /
`customFlags(custom)` (`user-templates-core.ts`, client-safe). `getDrillPatterns(userId)` already returns effective
`templates` plus `custom` flags. Writes go through `saveCustomTemplateAction` / `resetCustomTemplateAction`
(`src/features/patterns/actions.ts`). Review items, drill history and mastery are unaffected by switching templates.

**Auto-friend.** Completing onboarding calls `autoFriendInviter(userId)` (`src/features/social/friends.ts`), so an
invited member starts out as an accepted friend of whoever invited them.
