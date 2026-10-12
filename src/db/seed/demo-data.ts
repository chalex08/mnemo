/**
 * Demo data for local development: two fake friends with some history, so the feed,
 * leaderboard and dashboards have something to show. Idempotent (deterministic ids +
 * ON CONFLICT DO NOTHING). Run with `npm run db:seed:demo` (see demo.ts for safety guards).
 *
 * Demo users cannot sign in (no password / identity) — they exist only as friends.
 *
 * It also prepares the two password-enabled Playwright accounts (TEST_ADMIN_EMAIL /
 * TEST_MEMBER_EMAIL, created by hand in Supabase Auth): onboarded profiles test_admin and
 * test_member, friends with each other, with a little history. See tests/helpers/auth.ts.
 */
import { and, asc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import {
  activityEvents,
  attempts,
  authUsers,
  flashcards,
  friendships,
  invites,
  patterns,
  problems,
  profiles,
  reviewItems,
  reviewLogs,
  studySessions,
  templateDrills,
  userSettings,
} from "../schema";
import { applyRating, drillRatingToFsrs, newCardFields, outcomeToFsrs } from "../../lib/srs/core";
import { sessionMinutes } from "../../lib/sessions/core";
import type { ActivityPayloads } from "../../lib/activity";
import type { AttemptOutcome, DrillRating, Language, ReviewItemType, ReviewRating, StudySessionKind } from "../../types";
import { TEMPLATE_FIELD } from "../../features/patterns/language-fields";
import { uuidV5 } from "./content-schema";
import type { SeedDb } from "./content";

export const DEMO_USERS = [
  {
    id: "d3e40000-0000-4000-8000-000000000001",
    email: "demo1@mnemo.local",
    username: "demo_ada",
    displayName: "Ada (demo)",
    language: "cpp" as Language,
  },
  {
    id: "d3e40000-0000-4000-8000-000000000002",
    email: "demo2@mnemo.local",
    username: "demo_grace",
    displayName: "Grace (demo)",
    language: "python" as Language,
  },
] as const;

export const DEMO_USER_IDS: string[] = DEMO_USERS.map((u) => u.id);

/** The Playwright accounts. Their auth users already exist (with passwords); only profiles are seeded. */
export const TEST_USERS = [
  { role: "admin", envVar: "TEST_ADMIN_EMAIL", username: "test_admin", displayName: "Test Admin", language: "cpp" as Language },
  { role: "member", envVar: "TEST_MEMBER_EMAIL", username: "test_member", displayName: "Test Member", language: "python" as Language },
] as const;

export type TestUserEmails = Record<(typeof TEST_USERS)[number]["role"], string>;

/** Reads TEST_ADMIN_EMAIL / TEST_MEMBER_EMAIL, or returns null if either is missing. */
export function testUserEmailsFromEnv(env: Record<string, string | undefined>): TestUserEmails | null {
  const admin = env.TEST_ADMIN_EMAIL?.trim();
  const member = env.TEST_MEMBER_EMAIL?.trim();
  return admin && member ? { admin, member } : null;
}

/** Command-line flag that must be passed explicitly to seed demo data. */
export const ALLOW_DEMO_FLAG = "--allow-demo";

/**
 * Returns why the demo script must not run, or null if it may.
 * - NODE_ENV=production (or a Vercel production environment): always refused, even with the flag.
 * - Seeding (not `--remove`) requires the explicit `--allow-demo` flag on every run, so nothing
 *   (an env var, a CI step, a copied command) can seed demo users by accident.
 */
export function demoSeedBlockReason(env: Record<string, string | undefined>, argv: readonly string[] = []): string | null {
  if (env.NODE_ENV === "production" || env.VERCEL_ENV === "production") {
    return "NODE_ENV=production — the demo seed never runs in production";
  }
  if (!env.DATABASE_URL) return "DATABASE_URL is not set";
  try {
    new URL(env.DATABASE_URL);
  } catch {
    return "DATABASE_URL is not a valid URL";
  }
  if (!argv.includes("--remove") && !argv.includes(ALLOW_DEMO_FLAG)) {
    return `pass ${ALLOW_DEMO_FLAG} to confirm this is a dev database: npm run db:seed:demo -- ${ALLOW_DEMO_FLAG}`;
  }
  return null;
}

const did = (name: string) => uuidV5(`demo:${name}`);
const DAY = 86_400_000;

export type DemoCounts = {
  users: number;
  testUsers: number;
  friendships: number;
  attempts: number;
  drills: number;
  reviewItems: number;
  studySessions: number;
  activityEvents: number;
};

/**
 * Creates/refreshes the demo users and their history. Safe to re-run.
 * With `testUsers`, also prepares the Playwright accounts (their auth users must already exist).
 */
export async function seedDemo(db: SeedDb, opts: { now?: Date; testUsers?: TestUserEmails } = {}): Promise<DemoCounts> {
  const now = opts.now ?? new Date();
  const counts: DemoCounts = {
    users: 0,
    testUsers: 0,
    friendships: 0,
    attempts: 0,
    drills: 0,
    reviewItems: 0,
    studySessions: 0,
    activityEvents: 0,
  };

  await db
    .insert(authUsers)
    .values(DEMO_USERS.map((u) => ({ id: u.id, email: u.email })))
    .onConflictDoNothing();
  await db
    .insert(profiles)
    .values(
      DEMO_USERS.map((u) => ({
        userId: u.id,
        username: u.username,
        displayName: u.displayName,
        bio: "Demo account created by npm run db:seed:demo",
        onboarded: true,
        createdAt: new Date(now.getTime() - 14 * DAY),
      })),
    )
    .onConflictDoNothing();
  const existing = await db.select({ userId: profiles.userId }).from(profiles).where(inArray(profiles.userId, DEMO_USER_IDS));
  if (existing.length !== DEMO_USERS.length) {
    throw new Error(`Could not create demo profiles (usernames ${DEMO_USERS.map((u) => u.username).join(", ")} taken?)`);
  }
  counts.users = existing.length;
  await db
    .insert(userSettings)
    .values(DEMO_USERS.map((u) => ({ userId: u.id, preferredLanguage: u.language })))
    .onConflictDoNothing();

  const testUsers = opts.testUsers ? await ensureTestProfiles(db, opts.testUsers, now) : [];
  counts.testUsers = testUsers.length;

  // Friendships: every seeded (demo + test) user with every other one — never with real profiles.
  const seededIds = [...DEMO_USER_IDS, ...testUsers.map((t) => t.id)];
  for (const [i, a] of seededIds.entries()) {
    for (const b of seededIds.slice(i + 1)) counts.friendships += await ensureAcceptedFriendship(db, a, b, now);
  }

  const somePatterns = await db.select().from(patterns).orderBy(asc(patterns.orderIndex)).limit(3);
  const someProblems = await db.select().from(problems).orderBy(asc(problems.slug)).limit(4);
  const someCards = await db.select().from(flashcards).where(isNull(flashcards.createdBy)).limit(6);
  if (somePatterns.length === 0 || someProblems.length === 0) {
    console.warn("No patterns/problems found — run `npm run db:seed` first for attempts, drills and review items.");
  }

  const content = { patterns: somePatterns, problems: someProblems, cards: someCards, sessions: 5 };
  for (const [ui, u] of DEMO_USERS.entries()) await seedHistory(db, u, ui, now, counts, content);
  // The test users get a lighter history, so feature tests start from a nearly empty account.
  const light = { patterns: somePatterns.slice(0, 1), problems: someProblems.slice(0, 2), cards: someCards.slice(0, 2), sessions: 2 };
  for (const [ui, u] of testUsers.entries()) await seedHistory(db, u, ui, now, counts, light);

  return counts;
}

type HistoryContent = {
  patterns: (typeof patterns.$inferSelect)[];
  problems: (typeof problems.$inferSelect)[];
  cards: (typeof flashcards.$inferSelect)[];
  /** Number of past study sessions (one per day, at most 5). */
  sessions: number;
};

/** Attempts, drills, review items, study sessions and feed events for one user. Idempotent. */
async function seedHistory(
  db: SeedDb,
  u: { id: string; language: Language },
  ui: number,
  now: Date,
  counts: DemoCounts,
  content: HistoryContent,
) {
  const { patterns: somePatterns, problems: someProblems, cards: someCards } = content;
  const outcomes: AttemptOutcome[] = ["solved_clean", "solved_hints", "failed", "solved_clean"];
  const drillRatings: DrillRating[] = ["perfect", "minor_slip", "forgot"];
  const kinds = (["review", "new_problem", "drill", "learning", "review"] as StudySessionKind[]).slice(0, content.sessions);

  const events: (typeof activityEvents.$inferInsert)[] = [
    {
      id: did(`event:joined:${u.id}`),
      userId: u.id,
      type: "joined",
      payload: { invitedBy: null } satisfies ActivityPayloads["joined"],
      createdAt: new Date(now.getTime() - 14 * DAY),
    },
  ];

  const upsertReview = async (
    itemType: ReviewItemType,
    refId: string,
    language: Language | null,
    rating: ReviewRating | null,
    at: Date,
  ) => {
    const fields = rating ? applyRating(newCardFields(at), rating, at) : newCardFields(at);
    const id = did(`review:${u.id}:${itemType}:${refId}:${language ?? "-"}`);
    const res = await db
      .insert(reviewItems)
      .values({ id, userId: u.id, itemType, refId, language, ...fields, createdAt: at })
      .onConflictDoNothing()
      .returning({ id: reviewItems.id });
    counts.reviewItems += res.length;
    if (rating && res.length) {
      await db
        .insert(reviewLogs)
        .values({ id: did(`log:${id}`), userId: u.id, reviewItemId: id, rating, reviewedAt: at, durationMs: 60_000 })
        .onConflictDoNothing();
    }
  };

  for (const [i, p] of someProblems.entries()) {
    const outcome = outcomes[(i + ui) % outcomes.length];
    const startedAt = new Date(now.getTime() - (i + 1) * DAY - ui * 3_600_000);
    const attemptId = did(`attempt:${u.id}:${p.id}`);
    const durationSeconds = 600 + i * 240;
    const res = await db
      .insert(attempts)
      .values({
        id: attemptId,
        userId: u.id,
        problemId: p.id,
        language: u.language,
        startedAt,
        durationSeconds,
        outcome,
        code: u.language === "cpp" ? "// demo solution\n" : "# demo solution\n",
        keyInsight: "Demo attempt",
      })
      .onConflictDoNothing()
      .returning({ id: attempts.id });
    counts.attempts += res.length;
    await upsertReview("problem", p.id, u.language, outcomeToFsrs(outcome), startedAt);
    if (outcome === "solved_clean" || outcome === "solved_hints") {
      events.push({
        id: did(`event:solved:${attemptId}`),
        userId: u.id,
        type: "problem_solved",
        payload: {
          attemptId,
          problemId: p.id,
          slug: p.slug,
          title: p.title,
          language: u.language,
          outcome,
          durationSeconds,
        } satisfies ActivityPayloads["problem_solved"],
        createdAt: new Date(startedAt.getTime() + durationSeconds * 1000),
      });
    }
  }

  for (const [i, pat] of somePatterns.entries()) {
    const rating = drillRatings[(i + ui) % drillRatings.length];
    const createdAt = new Date(now.getTime() - (i + 1) * DAY + 7_200_000);
    const drillId = did(`drill:${u.id}:${pat.id}`);
    const durationSeconds = 180 + i * 60;
    const res = await db
      .insert(templateDrills)
      .values({
        id: drillId,
        userId: u.id,
        patternId: pat.id,
        language: u.language,
        code: pat[TEMPLATE_FIELD[u.language]],
        rating,
        durationSeconds,
        createdAt,
      })
      .onConflictDoNothing()
      .returning({ id: templateDrills.id });
    counts.drills += res.length;
    await upsertReview("template", pat.id, u.language, drillRatingToFsrs(rating), createdAt);
    events.push({
      id: did(`event:drill:${drillId}`),
      userId: u.id,
      type: "drill_completed",
      payload: {
        drillId,
        patternId: pat.id,
        slug: pat.slug,
        name: pat.name,
        language: u.language,
        rating,
        durationSeconds,
      } satisfies ActivityPayloads["drill_completed"],
      createdAt,
    });
  }

  for (const card of someCards) {
    await upsertReview("flashcard", card.id, null, null, new Date(now.getTime() - 2 * DAY));
  }

  for (const [d, kind] of kinds.entries()) {
    const startedAt = new Date(now.getTime() - (d + 1) * DAY + 18 * 3_600_000 - ui * 1_800_000);
    const endedAt = new Date(startedAt.getTime() + (20 + d * 9 + ui * 5) * 60_000);
    const res = await db
      .insert(studySessions)
      .values({
        id: did(`session:${u.id}:${d}`),
        userId: u.id,
        kind,
        startedAt,
        endedAt,
        minutes: sessionMinutes(startedAt, endedAt),
      })
      .onConflictDoNothing()
      .returning({ id: studySessions.id });
    counts.studySessions += res.length;
  }

  const ev = await db.insert(activityEvents).values(events).onConflictDoNothing().returning({ id: activityEvents.id });
  counts.activityEvents += ev.length;
  await db
    .update(profiles)
    .set({ lastActiveAt: new Date(now.getTime() - (ui + 1) * 3_600_000) })
    .where(and(eq(profiles.userId, u.id)));
}

/**
 * Looks up the test accounts' auth users by email and gives each an onboarded profile
 * (test_admin / test_member) and default settings. Returns them admin first.
 */
async function ensureTestProfiles(db: SeedDb, emails: TestUserEmails, now: Date) {
  const result: { id: string; language: Language }[] = [];
  for (const t of TEST_USERS) {
    const found = await db
      .select({ id: authUsers.id })
      .from(authUsers)
      .where(sql`lower(${authUsers.email}) = ${emails[t.role].toLowerCase()}`)
      .limit(2);
    if (found.length !== 1) {
      throw new Error(
        `${t.envVar}: expected exactly one Supabase auth user with that email, found ${found.length}. ` +
          "Create it in Supabase Auth (with a password) first.",
      );
    }
    const id = found[0].id;
    const [taken] = await db
      .select({ userId: profiles.userId })
      .from(profiles)
      .where(and(eq(profiles.username, t.username), ne(profiles.userId, id)))
      .limit(1);
    if (taken) throw new Error(`Username ${t.username} is already used by another profile`);

    await db
      .insert(profiles)
      .values({
        userId: id,
        username: t.username,
        displayName: t.displayName,
        bio: "Playwright test account created by npm run db:seed:demo",
        onboarded: true,
        createdAt: new Date(now.getTime() - 14 * DAY),
      })
      .onConflictDoUpdate({
        target: profiles.userId,
        set: { username: t.username, displayName: t.displayName, onboarded: true },
      });
    await db.insert(userSettings).values({ userId: id, preferredLanguage: t.language }).onConflictDoNothing();
    result.push({ id, language: t.language });
  }
  return result;
}

/** Makes a and b accepted friends, whatever state their pair is in. Returns 1 if a row was inserted. */
async function ensureAcceptedFriendship(db: SeedDb, a: string, b: string, now: Date): Promise<number> {
  const pair = or(
    and(eq(friendships.requesterId, a), eq(friendships.addresseeId, b)),
    and(eq(friendships.requesterId, b), eq(friendships.addresseeId, a)),
  );
  const [existing] = await db.select({ status: friendships.status }).from(friendships).where(pair).limit(1);
  if (!existing) {
    await db.insert(friendships).values({ requesterId: a, addresseeId: b, status: "accepted", respondedAt: now });
    return 1;
  }
  if (existing.status !== "accepted") {
    await db.update(friendships).set({ status: "accepted", respondedAt: now }).where(pair);
  }
  return 0;
}

/**
 * `npm run db:unseed:demo`: deletes the demo users (auth user + profile) and, with `testUsers`, the
 * test accounts' profiles, plus everything they created. Per-user tables cascade from profiles
 * (attempts, activity, reactions, friendships, challenges, …); invites they created are deleted
 * explicitly because invites.created_by is ON DELETE SET NULL. The test accounts' Supabase auth
 * users (and their passwords) are kept, and real users' rows are never touched.
 */
export async function removeDemo(
  db: SeedDb,
  opts: { testUsers?: TestUserEmails } = {},
): Promise<{ demoUsers: number; testProfiles: number }> {
  return db.transaction(async (tx) => {
    const emails = opts.testUsers ? Object.values(opts.testUsers).map((e) => e.toLowerCase()) : [];
    const testIds = emails.length
      ? (
          await tx
            .select({ id: profiles.userId })
            .from(profiles)
            .innerJoin(authUsers, eq(authUsers.id, profiles.userId))
            .where(inArray(sql`lower(${authUsers.email})`, emails))
        ).map((r) => r.id)
      : [];
    const ids = [...DEMO_USER_IDS, ...testIds];

    await tx.delete(invites).where(inArray(invites.createdBy, ids));
    const testProfiles = testIds.length
      ? await tx.delete(profiles).where(inArray(profiles.userId, testIds)).returning({ id: profiles.userId })
      : [];
    const demoUsers = await tx.delete(authUsers).where(inArray(authUsers.id, DEMO_USER_IDS)).returning({ id: authUsers.id });
    return { demoUsers: demoUsers.length, testProfiles: testProfiles.length };
  });
}
