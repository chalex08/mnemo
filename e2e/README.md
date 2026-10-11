# End-to-end tests (Playwright)

These tests drive a real browser against a running Mnemo app. They are **not** run in CI,
because the app needs a real Supabase project at request time.

## Running

1. Have a working `.env.local` (see the root README) and an applied database (`npm run db:migrate`).
2. Install the browser once: `npx playwright install chromium`
3. Run: `npm run test:e2e`
   - Playwright starts `npm run dev` for you, or reuses one already on http://localhost:3000.
   - Against another URL (e.g. a Vercel preview): `PLAYWRIGHT_BASE_URL=https://... npm run test:e2e`
     (PowerShell: `$env:PLAYWRIGHT_BASE_URL="https://..."; npm run test:e2e`).
   - Only desktop: `npx playwright test --project=chromium`. Debug UI: `npx playwright test --ui`.

## What is automated (`public.spec.ts`, signed out)

- Landing page loads.
- `/login` shows the GitHub button and an email field.
- Every app route (`/today`, `/patterns/...`, `/admin`, `/onboarding`, ...) redirects to `/login`.
- `/invite/bogus-token` shows the "isn't valid" message.
- `/invite-only` renders.

## Manual checklist: signed-in invite flow

Signed-in flows involve real OAuth / magic links, so check them by hand after auth changes.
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
