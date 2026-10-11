# Mnemo contracts (Stage 0)

This document describes the stable foundation that the six feature sessions build on.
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

---

## 1. File ownership rule

After Stage 0, **feature sessions may only create or edit**:

- files inside **their own route folders** (see the table below),
- files inside **`/src/features/<their-feature>/`** (components, queries, server actions, tests),
- the **content files they own** (`/content/*.json`, see table).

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

| Feature session | Routes (under `src/app/(app)/`) | Feature folder | Content files |
|---|---|---|---|
| **1. Patterns & drills** | `patterns/`, `patterns/[slug]/`, `drills/` | `src/features/patterns/`, `src/features/drills/` | `content/patterns.json` |
| **2. Problems & mistakes** | `problems/`, `problems/[slug]/`, `mistakes/` | `src/features/problems/`, `src/features/mistakes/` | `content/problems.json` |
| **3. Flashcards & recognition** | `flashcards/` | `src/features/flashcards/` | `content/flashcards.json`, `content/recognition.json` |
| **4. Today & dashboard** | `today/`, `dashboard/` | `src/features/today/`, `src/features/dashboard/` | — |
| **5. Mock & sprints** | `mock/`, `sprints/` | `src/features/mock/`, `src/features/sprints/` | — |
| **6. Social** | `friends/`, `feed/`, `leaderboard/`, `challenges/`, `u/[username]/` | `src/features/social/` | — |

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

- `src/db/schema.ts` — the schema (Drizzle). `src/db/index.ts` — `import { db } from "@/db"` (server-only;
  postgres-js with `prepare: false` for the Supabase transaction pooler).
- Migrations live in `drizzle/` and are generated by `npm run db:generate` and applied by `npm run db:migrate`
  (integrator only). drizzle-kit uses `MIGRATION_DATABASE_URL` if set, else `DATABASE_URL`.
- `auth.users` is declared only so that FKs can reference it; drizzle-kit never migrates the `auth` schema.

### Tables

| Group | Table | Notes |
|---|---|---|
| Membership | `profiles` | PK `user_id` → `auth.users.id` (cascade). `username` unique, `is_admin`, `invited_by`, `onboarded`, `last_active_at`. |
| | `invites` | `token` unique, `note`, `email` lock, `expires_at`, `used_by`/`used_at`, `revoked`. |
| Social | `friendships` | One row per **unordered** pair (unique index on `least/greatest`), `status` pending/accepted/declined, no self-friendship. |
| | `activity_events` | `type` (enum), `payload` jsonb typed by `ActivityPayloads`. |
| | `activity_reactions` | unique `(event_id, user_id, emoji)`; emoji ∈ `REACTION_EMOJIS`. |
| | `challenges` | from → to, `problem_id`, `language` (null = either), `status`, `completed_attempt_id`. |
| Settings | `user_settings` | PK `user_id`; created lazily by `getUserSettings()`. |
| Content (global seed) | `patterns` | `slug` unique, templates per language, triggers/pitfalls jsonb `string[]`. |
| | `problems` | `slug` unique, `difficulty`, `lists` jsonb `string[]`, original `summary`. |
| | `problem_patterns` | M:N, PK `(problem_id, pattern_id)`. |
| | `flashcards` | `deck` trigger/syntax/complexity; `language` only for syntax cards; `created_by` null = seeded, else **private to creator**. |
| | `recognition_items` | `answer_pattern_id`, data structure, complexity, optional `problem_id`. |
| Practice (per user) | `attempts` | problem × language, `outcome`, `code`, `key_insight`, `is_mock`. |
| | `mistakes` | category enum, optional attempt/pattern/language. |
| | `template_drills` | pattern × language, `rating` perfect/minor_slip/forgot. |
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
type Language = "cpp" | "python";
LANGUAGES: Record<Language, { id; displayName; monacoId; extension; tabSize }>
// cpp:    { displayName: "C++",    monacoId: "cpp",    extension: "cpp", tabSize: 2 }
// python: { displayName: "Python", monacoId: "python", extension: "py",  tabSize: 4 }
LANGUAGE_IDS: Language[]
isLanguage(value): value is Language
```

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
//   problemTimerMinutes: 15, shareSolutionsWithFriends: true }

await updateUserSettings(user.id, { problemTimerMinutes: 20 });  // zod-validated; throws ZodError if invalid
```

Bounds: `weeklyHoursTarget` 0–80, `newFlashcardsPerDay` 0–200, `problemTimerMinutes` 1–180 (integers).
Client action: `setPreferredLanguageAction(language)` from `@/lib/settings/actions` (used by the global toggle).

**Feature expectations:** the problem timer defaults to `problemTimerMinutes`, new flashcards per day are capped by
`newFlashcardsPerDay`, and other users' attempt code is shown only if the owner has `shareSolutionsWithFriends`
**and** `canViewUserData` returns true.

## 8. Spaced repetition (SRS)

`@/lib/srs` (server-only) is the **only** way any feature touches spaced repetition. Pure helpers
(client-safe) live in `@/lib/srs/core`. It uses ts-fsrs with its default parameters.

| `itemType` | `refId` | `language` |
|---|---|---|
| `template` | `patterns.id` | **required** — C++ and Python are scheduled independently |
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
| `problem_redo` | Problems (later solve) | same as `problem_solved` |
| `template_mastered` | Patterns/drills | `{ patternId, slug, name, language }` |
| `drill_completed` | Patterns/drills | `{ drillId, patternId, slug, name, language, rating, durationSeconds }` |
| `mock_completed` | Mock | `{ mockSessionId, language, problemCount, solvedCount, durationMinutes }` |
| `sprint_completed` | Sprints | `{ name, problemsSolved, minutes, language }` |
| `streak_milestone` | Today/dashboard | `{ days }` |
| `pattern_mastered` | Patterns/drills | `{ patternId, slug, name }` |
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
  "templateCpp": "…", "templatePython": "…", "timeComplexity": "O(n)", "spaceComplexity": "O(1)",
  "pitfallsCommon": ["…"], "pitfallsCpp": ["…"], "pitfallsPython": ["…"], "notesMd": "…" }

// content/problems.json  (patterns = pattern slugs)
{ "slug": "two-sum-ii-input-array-is-sorted", "title": "Two Sum II - Input Array Is Sorted",
  "url": "https://leetcode.com/problems/two-sum-ii-input-array-is-sorted/", "difficulty": "medium",
  "lists": ["neetcode150"], "summary": "…original paraphrase (≤600 chars)…", "patterns": ["two-pointers"] }

// content/flashcards.json  (language required for deck "syntax", forbidden otherwise; pattern = optional slug)
{ "key": "syntax-cpp-sort-descending", "deck": "syntax", "language": "cpp", "front": "…", "back": "…" }
{ "key": "trigger-sorted-pair-sum", "deck": "trigger", "front": "…", "back": "…", "pattern": "two-pointers" }

// content/recognition.json  (pattern = slug, problem = optional slug)
{ "key": "recog-sorted-pair-target", "summary": "…", "pattern": "two-pointers",
  "dataStructure": "Array", "complexity": "O(n) time, O(1) space", "problem": "two-sum-ii-input-array-is-sorted" }
```

The demo seed exists for local testing of social features and must **never run in production**.

| Command | What it does |
|---|---|
| `npm run db:seed:demo` | Seeds a local database (idempotent) |
| `ALLOW_DEMO_SEED=1 npm run db:seed:demo` | Required for any non-local host (`true` also works; set it in `.env.local` only, never on Vercel) |
| `npm run db:unseed:demo` | Removes the demo users, the test profiles, and everything they created (same as `db:seed:demo -- --remove`) |

`NODE_ENV=production` always refuses. Run `db:seed` first. The demo seed creates:

- `demo_ada` (C++) and `demo_grace` (Python): fake users (no login), with attempts, drills, review items, study sessions
  and feed events.
- `test_admin` (C++) and `test_member` (Python): onboarded profiles for the password test accounts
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
- **CI** runs typecheck, lint, unit tests and build on every push and PR. Keep all four green.
