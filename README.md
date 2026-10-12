# Mnemo

Mnemo is a small web app for learning LeetCode patterns through memorisation, spaced repetition
and deliberate practice: pattern notes, template drills, problem attempts, flashcards, timed sprints,
mock interviews, a mistake log, and a light social layer (friends, feed, leaderboard, challenges).

It is built for an **invite-only group of fewer than 10 friends** and runs entirely on free tiers
(Vercel Hobby + Supabase Free). There are no paid services and no external API keys.

## Stack

- **Next.js 16** (App Router, React 19, TypeScript strict). Note: `src/proxy.ts` replaces `middleware.ts`.
- **Tailwind CSS v4** + **shadcn/ui**, `next-themes` (dark by default), `lucide-react`
- **Supabase**: Auth only (GitHub OAuth + email magic link) via `@supabase/ssr`
- **Postgres** (Supabase) via **Drizzle ORM** + `postgres-js`; migrations with `drizzle-kit`
- **ts-fsrs** for spaced repetition, **Monaco** editor, **zod** validation
- **Vitest** (unit tests, DB tests on in-memory PGlite) and **Playwright** (e2e)

Authorisation is deliberately simple: no RLS and no rate limiting. Every server action and loader
checks the current user in the data layer (`@/lib/auth`).

## Local setup

### 1. Prerequisites

- Node.js 24 LTS (anything Next 16 supports, >= 20.9, works) and npm
- `npm ci`

### 2. Supabase project

> Development and e2e tests should use their **own** Supabase project, separate from production
> (tests create and delete data, and the demo seed adds fake users). See
> [Separate dev database](#separate-dev-database) for the full setup.

1. Create a free project at [supabase.com](https://supabase.com). Save the database password.
2. **GitHub sign-in.** On GitHub go to *Settings → Developer settings → OAuth Apps → New OAuth App*:
   - Homepage URL: `http://localhost:3000` (or your production URL)
   - Authorization callback URL: `https://<project-ref>.supabase.co/auth/v1/callback`
   - In Supabase, open *Authentication → Sign In / Providers → GitHub*, enable it and paste the
     client ID and client secret.
3. **Email (magic link).** In *Authentication → Sign In / Providers → Email*, make sure it is enabled.
   Supabase's built-in email sender currently **only delivers to members of your Supabase
   organization** and is heavily rate-limited, so friends signing in by magic link may not receive the email.
   GitHub is the dependable sign-in method. For magic links to work for everyone you'd need custom SMTP
   (a free tier of an email provider, configured in *Authentication → Emails → SMTP settings*). The link must be opened in the same
   browser where the invite was accepted, because the invite cookie lives there.
4. **URL configuration.** In *Authentication → URL Configuration*:
   - Site URL: `http://localhost:3000` for development (switch to the production URL once deployed)
   - Redirect URLs: `http://localhost:3000/**` and `https://<prod-domain>/**` (wildcards, because the
     callback can carry a `?next=` parameter)

### 3. Environment

```sh
cp .env.example .env.local
```

Fill in every value; `.env.example` explains where each one comes from. Never commit `.env.local`.

### 4. Database

```sh
npm run db:migrate     # apply the migrations in ./drizzle
npm run db:seed        # load patterns / problems / flashcards content (safe to re-run)
```

- After changing `src/db/schema.ts`, run `npm run db:generate` to write a new SQL migration into
  `./drizzle`. Review it, commit it, then run `npm run db:migrate`.
- drizzle-kit uses `MIGRATION_DATABASE_URL` if set (session pooler or direct connection, the better
  choice for DDL), otherwise `DATABASE_URL`.
- `npm run db:studio` opens Drizzle Studio.
- **Demo data (dev databases only):** `npm run db:seed:demo -- --allow-demo` creates fake users and
  activity, plus profiles for the Playwright test accounts. It refuses to run without the
  `--allow-demo` flag, and always refuses when `NODE_ENV=production`. Seeded users only befriend
  each other. `npm run db:unseed:demo` removes them again. Never run it against production.

### 5. Run

```sh
npm run dev            # http://localhost:3000
```

Sign in first with an email listed in `ADMIN_EMAILS`. Admins don't need an invite.

## Tests and checks

```sh
npm run typecheck
npm run lint
npm test               # Vitest unit tests (no external services needed)
npm run test:e2e       # Playwright; needs a configured .env.local, see e2e/README.md
```

CI (`.github/workflows/ci.yml`) runs typecheck, lint, unit tests and a production build with
placeholder env vars on every push and pull request. Playwright doesn't run in CI because it needs Supabase.

## Deploying (Vercel Hobby)

1. Push to GitHub and import the repo in Vercel (framework preset Next.js; the defaults are fine).
2. Set these environment variables (Production, and Preview if you use it): `NEXT_PUBLIC_SUPABASE_URL`,
   `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `DATABASE_URL` (transaction pooler, port 6543), `ADMIN_EMAILS`,
   and `NEXT_PUBLIC_SITE_URL=https://<project>.vercel.app`. Never set the `TEST_*` variables there.
3. In Supabase *Authentication → URL Configuration*, set the Site URL to the production URL and add
   `https://<project>.vercel.app/auth/callback` to Redirect URLs. The GitHub OAuth App callback stays
   the Supabase URL.
4. Functions must run next to the database. `vercel.json` pins them to `syd1` (Sydney), matching
   the Supabase project in `ap-southeast-2`. If your Supabase project is in another region, change
   `regions` to the nearest Vercel region: each page makes several sequential DB round trips, so a
   cross-ocean hop adds about a second to every page.
5. Run migrations and the content seed **from your machine** against the production database.
   Point `DATABASE_URL` / `MIGRATION_DATABASE_URL` at it (for example in a temporary shell
   environment), then run `npm run db:migrate && npm run db:seed`. Vercel builds never touch the database.

### Keepalive (GitHub Actions)

Supabase Free pauses projects after about a week without activity. `.github/workflows/keepalive.yml`
runs `select 1` against the database every 3 days.

- Add a repository secret **`DATABASE_URL`** (*Settings → Secrets and variables → Actions → New
  repository secret*) holding the production connection string.
- To trigger it manually, go to *Actions → Supabase keepalive → Run workflow*, or run
  `gh workflow run keepalive.yml`.
- GitHub **disables scheduled workflows after 60 days without repository activity**. If that happens,
  re-enable the workflow from the Actions tab. If the project does get paused, restore it from the
  Supabase dashboard.

## Separate dev database

Production and development currently share one Supabase project. Before the next round of feature
work, move development and testing to a second free project (the free plan allows two), so e2e runs,
the demo seed and experimental migrations never touch real members' data. Production stays exactly
as it is.

### 1. Create the dev project

1. In the Supabase dashboard, *New project*. Name it e.g. `mnemo-dev`, pick the **same region** as
   production (`ap-southeast-2`, Sydney) and save the database password somewhere safe.
2. Wait for it to finish provisioning.

### 2. Configure auth for local development

1. *Authentication → URL Configuration*:
   - Site URL: `http://localhost:3000`
   - Redirect URLs: `http://localhost:3000/**` (add `http://localhost:3100/**` etc. if you run
     the dev server or Playwright on other ports)
2. *Authentication → Sign In / Providers → Email*: leave it enabled (the test accounts use email +
   password).
3. Optional, for GitHub sign-in locally: create a **second** GitHub OAuth App (*GitHub → Settings →
   Developer settings → OAuth Apps → New OAuth App*) with Homepage URL `http://localhost:3000` and
   callback `https://<dev-project-ref>.supabase.co/auth/v1/callback`, then enable *GitHub* under
   *Sign In / Providers* in the dev project with its client ID and secret. Don't reuse the production
   OAuth App: its callback points at the production project.

### 3. Create the two test accounts

In the dev project, *Authentication → Users → Add user → Create new user*, twice, with **Auto Confirm
User** ticked:

- an admin test account (e.g. `you+mnemo-admin@yourdomain`), and
- a member test account (e.g. `you+mnemo-member@yourdomain`),

each with a strong password. These exist only in the dev project.

### 4. Point `.env.local` at the dev project

From the dev project (*Connect* button, and *Project Settings → API*), set in `.env.local`:

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<dev-project-ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | the dev project's publishable (anon) key |
| `DATABASE_URL` | dev **transaction** pooler string (port 6543) |
| `MIGRATION_DATABASE_URL` | dev **session** pooler string (port 5432) |
| `ADMIN_EMAILS` | your own email **and** the admin test account's email |
| `NEXT_PUBLIC_SITE_URL` | `http://localhost:3000` |
| `TEST_ADMIN_EMAIL` / `TEST_ADMIN_PASSWORD` | the admin test account |
| `TEST_MEMBER_EMAIL` / `TEST_MEMBER_PASSWORD` | the member test account |

After this, `.env.local` contains **no production values**. Production's are only in Vercel's
environment variables and the GitHub `DATABASE_URL` secret (keep a copy of the production
connection strings in your password manager for running production migrations). To double-check,
the project ref in `NEXT_PUBLIC_SUPABASE_URL` must differ from the one in Vercel.

### 5. Migrate and seed the dev database

```sh
npm run db:migrate                      # all migrations in ./drizzle
npm run db:seed                         # patterns, problems, flashcards, recognition items
npm run db:seed:demo -- --allow-demo    # demo friends + profiles for the two test accounts
```

### 6. Check it works

```sh
npm run dev          # sign in at http://localhost:3000 (GitHub, if you set up the dev OAuth App)
npm test             # unit tests; src/db/client.test.ts also runs a burst test against the dev DB
npm run test:e2e     # Playwright against the dev server and dev database
```

### From then on

- Day-to-day development, `db:seed:demo`, `db:unseed:demo` and `test:e2e` all run against the dev
  project through `.env.local`.
- Free projects pause after about 7 days without activity. The keepalive workflow only pings
  production; if the dev project pauses, restore it from the Supabase dashboard.
- **Production migrations** are run deliberately from a temporary shell that overrides `.env.local`
  (variables already in the environment win over the file). For example, in PowerShell:

  ```powershell
  $env:MIGRATION_DATABASE_URL = "<production session pooler URL>"
  $env:DATABASE_URL = "<production transaction pooler URL>"
  npm run db:migrate
  npm run db:seed        # only if content changed; never db:seed:demo or test:e2e here
  ```

  Close that shell afterwards so the production variables don't linger.

## How invites work

- **Admins** are the users whose email is in `ADMIN_EMAILS` (comma-separated, case-insensitive).
  Admins can always sign in and can open `/admin`.
- An admin creates an invite at **`/admin/invites`**. That produces a link
  `NEXT_PUBLIC_SITE_URL/invite/<token>`, which you send to your friend yourself (Mnemo sends no email).
- Invites are **single-use**, can optionally be **locked to one email address**, and **expire after
  14 days** by default. Admins can revoke an unused invite.
- On the invite page your friend signs in with GitHub or a magic link. The auth callback
  (`/auth/callback`) exchanges the code for a session, then:
  - an existing member is signed in;
  - a new user with a valid invite (and the matching email, if the invite is locked) uses up the
    invite, gets a profile, and goes to `/onboarding`;
  - an admin gets a profile without needing an invite;
  - anyone else is signed out and sent to **`/invite-only`**.
- **Removing members:** an admin removes a member from `/admin`. That member loses access to the
  app on their next request.

## Free tier limits

These are the limits at the time of writing. They change, so check the providers' pricing pages.
Mnemo is built to stay well inside them for a handful of users.

- **Vercel Hobby:** personal, **non-commercial** use only. Serverless function duration is capped
  (seconds up to about a minute, depending on configuration), and bandwidth and function invocations
  have monthly allowances. Mnemo uses no Vercel Cron and no heavy or long-running functions.
- **Supabase Free:** about a **500 MB** database, about **5 GB of egress** a month, and **2 free
  projects** per account. Projects **auto-pause after 7 days of inactivity**, which is why the
  keepalive workflow exists. The **built-in auth email (SMTP) has a very low hourly rate limit**
  (only a few emails an hour), so magic links can be throttled. **Use GitHub sign-in as the main
  method** and keep magic links as a fallback. You can set up custom SMTP later if you need it.
- **GitHub Actions:** unlimited minutes for public repos, and a monthly free-minute quota for private
  repos. CI is a single job, and the keepalive runs for a few seconds every 3 days.

### Expected monthly usage for ~10 users

A rough estimate, assuming 10 active members practising about 45 minutes on 20 days a month, with
about 60 page loads or server actions per member per day (so about **12,000 requests a month**):

| Resource | Estimate per month | Free allowance (approx.) |
|---|---|---|
| Vercel function invocations | ~12k | 1M |
| Vercel active CPU | ~20–40 min (most requests take 50–150 ms, mostly waiting on the DB) | 4 h |
| Vercel edge requests (pages + static assets) | ~150–300k | 1M |
| Vercel bandwidth | ~1–2 GB (Monaco itself loads from the jsDelivr CDN, not Vercel) | 100 GB |
| Supabase database growth | ~5 MB (review logs, attempts with code, drills, events); content is ~3 MB once | 500 MB total |
| Supabase egress | ~0.5–1.5 GB (query results to Vercel; /dashboard is the heaviest page) | 5 GB |
| Supabase auth | 10 monthly active users; GitHub sign-in sends no email | 50k MAU |
| Pooler connections | ≤ 5 per warm Vercel instance (`src/db/client.ts`) | 200 clients |
| GitHub Actions | CI ~1.5 min per push + keepalive ~10 × 10 s | 2,000 min (private repo) |

So the app uses well under 10% of every limit. The only limit you're likely to hit is the
built-in auth email rate limit, if people rely on magic links instead of GitHub. No function runs
anywhere near the Hobby timeout: every page and action is a handful of bounded queries, there is
no cron, and nothing runs in the background.

## Project workflow

Mnemo is built in stages:

- **Stage 0 (foundation):** schema, auth and invites, the app shell, shared libraries (`@/lib/*`,
  `@/types`), CI and docs. Its public APIs are documented in [`docs/CONTRACTS.md`](docs/CONTRACTS.md).
- **6 feature sessions** then build the feature pages in parallel against those contracts.

**File ownership rule:** each session edits only the files it owns (its feature routes and
`src/features/<feature>/**`). Shared files (`src/db/schema.ts`, `src/lib/**`, shared components,
auth, navigation, `package.json`) are changed only by the integrator. A feature session that needs
one of those changed files a request in [`docs/CHANGE_REQUESTS.md`](docs/CHANGE_REQUESTS.md) and
keeps working against the existing contract.
