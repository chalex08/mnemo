/**
 * Demo data for local development: two fake friends with some history, so the feed,
 * leaderboard and dashboards have something to show. Idempotent (deterministic ids +
 * ON CONFLICT DO NOTHING). Run with `npm run db:seed:demo` (see demo.ts for safety guards).
 *
 * Demo users cannot sign in (no password / identity) — they exist only as friends.
 */
import { and, asc, eq, inArray, isNull, notInArray } from "drizzle-orm";
import {
  activityEvents,
  attempts,
  authUsers,
  flashcards,
  friendships,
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

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]", "host.docker.internal", "db", "postgres"]);

/**
 * Returns why the demo seed must not run, or null if it may.
 * - NODE_ENV=production: always refused.
 * - DATABASE_URL pointing at a non-local host (e.g. Supabase): refused unless ALLOW_DEMO_SEED=1.
 */
export function demoSeedBlockReason(env: Record<string, string | undefined>): string | null {
  if (env.NODE_ENV === "production") return "NODE_ENV=production — the demo seed never runs in production";
  const url = env.DATABASE_URL;
  if (!url) return "DATABASE_URL is not set";
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    return "DATABASE_URL is not a valid URL";
  }
  if (!LOCAL_HOSTS.has(host) && env.ALLOW_DEMO_SEED !== "1") {
    return `DATABASE_URL host "${host}" is not local. Re-run with ALLOW_DEMO_SEED=1 if this really is a dev database.`;
  }
  return null;
}

const did = (name: string) => uuidV5(`demo:${name}`);
const DAY = 86_400_000;

export type DemoCounts = {
  users: number;
  friendships: number;
  attempts: number;
  drills: number;
  reviewItems: number;
  studySessions: number;
  activityEvents: number;
};

/** Creates/refreshes the demo users and their history. Safe to re-run. */
export async function seedDemo(db: SeedDb, opts: { now?: Date } = {}): Promise<DemoCounts> {
  const now = opts.now ?? new Date();
  const counts: DemoCounts = {
    users: 0,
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

  // Friendships: demo users with each other and with every real profile.
  const real = await db.select({ userId: profiles.userId }).from(profiles).where(notInArray(profiles.userId, DEMO_USER_IDS));
  const pairs: [string, string][] = [[DEMO_USERS[0].id, DEMO_USERS[1].id]];
  for (const r of real) for (const d of DEMO_USER_IDS) pairs.push([d, r.userId]);
  const inserted = await db
    .insert(friendships)
    .values(pairs.map(([a, b]) => ({ requesterId: a, addresseeId: b, status: "accepted" as const, respondedAt: now })))
    .onConflictDoNothing()
    .returning({ id: friendships.id });
  counts.friendships = inserted.length;

  const somePatterns = await db.select().from(patterns).orderBy(asc(patterns.orderIndex)).limit(3);
  const someProblems = await db.select().from(problems).orderBy(asc(problems.slug)).limit(4);
  const someCards = await db.select().from(flashcards).where(isNull(flashcards.createdBy)).limit(6);
  if (somePatterns.length === 0 || someProblems.length === 0) {
    console.warn("No patterns/problems found — run `npm run db:seed` first for attempts, drills and review items.");
  }

  const outcomes: AttemptOutcome[] = ["solved_clean", "solved_hints", "failed", "solved_clean"];
  const drillRatings: DrillRating[] = ["perfect", "minor_slip", "forgot"];
  const kinds: StudySessionKind[] = ["review", "new_problem", "drill", "learning", "review"];

  for (const [ui, u] of DEMO_USERS.entries()) {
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
          code: u.language === "cpp" ? pat.templateCpp : pat.templatePython,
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

  return counts;
}

/** Deletes the demo users and (via cascades) everything they own. */
export async function removeDemo(db: SeedDb): Promise<number> {
  const deleted = await db.delete(authUsers).where(inArray(authUsers.id, DEMO_USER_IDS)).returning({ id: authUsers.id });
  return deleted.length;
}
