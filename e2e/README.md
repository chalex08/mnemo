# End-to-end tests (Playwright)

These tests drive a real browser against a running Mnemo app. They are **not** run in CI,
because the app needs a real Supabase project at request time.

## Running

1. Have a working `.env.local` (see the root README) and an applied database (`npm run db:migrate`).
2. Add the test accounts' credentials to `.env.local`: `TEST_ADMIN_EMAIL`, `TEST_ADMIN_PASSWORD`,
   `TEST_MEMBER_EMAIL` and `TEST_MEMBER_PASSWORD`. Create both users in Supabase (Authentication -> Users -> Add user,
   with a password, auto-confirmed), and put `TEST_ADMIN_EMAIL` in `ADMIN_EMAILS`.
3. Give them profiles once: `npm run db:seed` then `npm run db:seed:demo` (non-local DB: `ALLOW_DEMO_SEED=1`).
4. Install the browser once: `npx playwright install chromium`
5. Run: `npm run test:e2e`
   - Playwright starts `npm run dev -- --port $PORT` for you (`PORT` defaults to 3000), or reuses a server
     already on that port. Other port: `PORT=3100 npm run test:e2e` (PowerShell: `$env:PORT="3100"; npm run test:e2e`).
   - Against another URL: `PLAYWRIGHT_BASE_URL=https://... npm run test:e2e`. Signed-in specs will fail there if it's
     a production build, because password sign-in only exists outside production.
   - Only desktop: `npx playwright test --project=chromium`. Debug UI: `npx playwright test --ui`.

## What is automated (`public.spec.ts`, signed out)

- Landing page loads.
- `/login` shows the GitHub button and an email field.
- Every app route (`/today`, `/patterns/...`, `/admin`, `/onboarding`, ...) redirects to `/login`.
- `/invite/bogus-token` shows the "isn't valid" message.
- `/invite-only` renders.

## Signed-in tests (`signed-in.spec.ts`)

Use `loginAs(page, "admin" | "member")` from `tests/helpers/auth.ts` (see CONTRACTS.md, "Testing"). It signs in
with email + password through `/auth/password`, which returns 404 in production builds, and leaves the page
on `/today`. Covered so far: a member lands on `/today` and is bounced from `/login`; members get the not-found page
on `/admin`; admins can open `/admin` and `/admin/invites`; `/login` never shows a password field.

## Manual checklist: invite flow

The invite flow itself involves real OAuth / magic links, so check it by hand after auth changes.
Use two browsers (or a normal + private window): **A** = admin (email in `ADMIN_EMAILS`), **B** = new friend.

- [ ] A signs in with GitHub. Lands on `/onboarding` first time, then `/today`.
- [ ] A opens `/admin/invites`, creates an invite (optionally locked to B's email), copies the `/invite/<token>` link.
- [ ] B (signed out) visits the link: sees the invite page and can sign in with GitHub or magic link.
- [ ] After signing in, B is sent through `/auth/callback` to `/onboarding`, picks a username, lands on `/today`.
- [ ] A's feed shows B "joined"; the invite now shows as used in `/admin/invites`.
- [ ] Re-opening the same invite link (as anyone) shows it is no longer valid (single-use).
- [ ] Email-locked invite opened by a different email is rejected.
- [ ] A brand-new account signing in **without** an invite ends up on `/invite-only`.
- [ ] B cannot open `/admin` or `/admin/invites` (404).
- [ ] A removes B from `/admin`; B's next request is signed out / sent to `/invite-only`.
- [ ] Mobile viewport: nav usable, no horizontal scroll on `/today` and `/login`.
