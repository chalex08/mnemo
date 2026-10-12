import { beforeAll, describe, expect, it } from "vitest";
import { eq, inArray, sql } from "drizzle-orm";
import { activityEvents, authUsers, flashcards, friendships, invites, patterns, problemPatterns, problems, profiles } from "../schema";
import { createTestDb, createTestUser, makeFriends, type TestDb } from "@/test/db";
import {
  ContentValidationError,
  flashcardId,
  uuidV5,
  validateContent,
  type ContentBundle,
} from "./content-schema";
import { loadContent, seedContent } from "./content";
import { DEMO_USER_IDS, demoSeedBlockReason, removeDemo, seedDemo, testUserEmailsFromEnv } from "./demo-data";

describe("content files", () => {
  it("content/*.json are valid", async () => {
    const content = await loadContent();
    expect(content.patterns.length).toBeGreaterThan(0);
    expect(content.problems.length).toBeGreaterThan(0);
    expect(content.flashcards.length).toBeGreaterThan(0);
    expect(content.recognition.length).toBeGreaterThan(0);
  });
});

describe("content validation", () => {
  const base = () => ({
    patterns: [{ slug: "p1", name: "P1", category: "c", orderIndex: 0, summary: "s" }],
    problems: [
      { slug: "q1", title: "Q1", url: "https://example.com/q1", difficulty: "easy", patterns: ["p1"] },
    ],
    flashcards: [{ key: "k1", deck: "syntax", language: "cpp", front: "f", back: "b" }],
    recognition: [{ key: "r1", summary: "s", pattern: "p1", problem: "q1" }],
  });

  it("accepts minimal entries and applies defaults", () => {
    const c = validateContent(base());
    expect(c.patterns[0].triggers).toEqual([]);
    expect(c.flashcards[0].pattern).toBeNull();
    expect(c.recognition[0].dataStructure).toBe("");
  });

  it("reports shape errors, unknown refs, duplicates and language rules", () => {
    const bad = base() as Record<string, unknown[]>;
    bad.problems.push({ slug: "q1", title: "dup", url: "https://example.com", difficulty: "easy", patterns: ["nope"] });
    bad.flashcards.push({ key: "k2", deck: "trigger", language: "python", front: "f", back: "b" });
    bad.flashcards.push({ key: "k3", deck: "syntax", front: "f", back: "b" });
    bad.recognition.push({ key: "r2", summary: "s", pattern: "missing" });
    let err: unknown;
    try {
      validateContent(bad as never);
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(ContentValidationError);
    const msg = (err as Error).message;
    expect(msg).toMatch(/only syntax cards may set a language/);
    expect(msg).toMatch(/syntax cards need a language/);

    const bad2 = base() as Record<string, unknown[]>;
    bad2.problems.push({ slug: "q1", title: "dup", url: "https://example.com", difficulty: "easy", patterns: ["nope"] });
    bad2.recognition.push({ key: "r2", summary: "s", pattern: "missing" });
    expect(() => validateContent(bad2 as never)).toThrow(/duplicate slug "q1"[\s\S]*unknown pattern "nope"[\s\S]*unknown pattern "missing"/);

    const bad3 = base() as Record<string, unknown[]>;
    (bad3.patterns[0] as Record<string, unknown>).slug = "Not Kebab";
    (bad3.patterns[0] as Record<string, unknown>).extra = 1;
    expect(() => validateContent(bad3 as never)).toThrow(/patterns\.json \[0\.slug\]/);
  });
});

describe("uuidV5", () => {
  it("matches the RFC test vector and is deterministic", () => {
    expect(uuidV5("www.example.com", "6ba7b810-9dad-11d1-80b4-00c04fd430c8")).toBe(
      "2ed6657d-e927-568b-95e1-2665a8aea6a2",
    );
    expect(flashcardId("a")).toBe(flashcardId("a"));
    expect(flashcardId("a")).not.toBe(flashcardId("b"));
  });
});

describe("seedContent + seedDemo (PGlite)", () => {
  let db: TestDb;
  let content: ContentBundle;
  beforeAll(async () => {
    db = await createTestDb();
    content = await loadContent();
  });

  async function rowCount(name: string) {
    const r = await db.execute<{ n: number }>(sql.raw(`select count(*)::int as n from ${name}`));
    return r.rows[0].n;
  }

  it("is idempotent and updates in place", async () => {
    const first = await seedContent(db, content);
    expect(first.patterns).toBe(content.patterns.length);
    const second = await seedContent(db, content);
    expect(second).toEqual(first);
    expect(await rowCount("patterns")).toBe(content.patterns.length);
    expect(await rowCount("problems")).toBe(content.problems.length);
    expect(await rowCount("problem_patterns")).toBe(first.problemPatterns);
    expect(await rowCount("flashcards")).toBe(content.flashcards.length);
    expect(await rowCount("recognition_items")).toBe(content.recognition.length);

    // Edit content: updated fields are written, ids stay stable.
    const [before] = await db.select().from(patterns).where(eq(patterns.slug, content.patterns[0].slug));
    const edited: ContentBundle = {
      ...content,
      patterns: content.patterns.map((p, i) => (i === 0 ? { ...p, name: "Renamed" } : p)),
      flashcards: content.flashcards.map((f, i) => (i === 0 ? { ...f, back: "new back" } : f)),
    };
    await seedContent(db, edited);
    const [after] = await db.select().from(patterns).where(eq(patterns.slug, content.patterns[0].slug));
    expect(after.id).toBe(before.id);
    expect(after.name).toBe("Renamed");
    const [card] = await db.select().from(flashcards).where(eq(flashcards.id, flashcardId(content.flashcards[0].key)));
    expect(card.back).toBe("new back");

    // problem_patterns are replaced per problem.
    const prob = content.problems[0];
    const otherPattern = content.patterns.find((p) => !prob.patterns.includes(p.slug))!;
    await seedContent(db, { ...content, problems: content.problems.map((p, i) => (i === 0 ? { ...p, patterns: [otherPattern.slug] } : p)) });
    const [probRow] = await db.select().from(problems).where(eq(problems.slug, prob.slug));
    const links = await db.select().from(problemPatterns).where(eq(problemPatterns.problemId, probRow.id));
    const [otherRow] = await db.select().from(patterns).where(eq(patterns.slug, otherPattern.slug));
    expect(links.map((l) => l.patternId)).toEqual([otherRow.id]);

    // Recognition items link to problems by slug.
    const linked = content.recognition.filter((r) => r.problem).length;
    const withProblem = await db.execute<{ n: number }>(sql`select count(*)::int as n from recognition_items where problem_id is not null`);
    expect(withProblem.rows[0].n).toBe(linked);
  });

  it("demo seed is idempotent and never befriends real users", async () => {
    const real = await createTestUser(db);
    const first = await seedDemo(db);
    expect(first.users).toBe(2);
    expect(first.friendships).toBe(1); // demo1-demo2 only
    expect(first.activityEvents).toBeGreaterThan(2);
    expect(first.reviewItems).toBeGreaterThan(0);
    expect(first.studySessions).toBe(10);

    const again = await seedDemo(db);
    expect(again).toEqual({ ...first, friendships: 0, attempts: 0, drills: 0, reviewItems: 0, studySessions: 0, activityEvents: 0 });

    const realFriends = await db
      .select()
      .from(friendships)
      .where(sql`${friendships.requesterId} = ${real.userId} or ${friendships.addresseeId} = ${real.userId}`);
    expect(realFriends).toHaveLength(0);

    const joined = await db.select().from(activityEvents).where(eq(activityEvents.type, "joined"));
    expect(joined).toHaveLength(2);

    expect(await removeDemo(db)).toEqual({ demoUsers: 2, testProfiles: 0 });
    const left = await db.execute<{ n: number }>(
      sql`select count(*)::int as n from profiles where user_id in (${sql.join(DEMO_USER_IDS.map((id) => sql`${id}`), sql`, `)})`,
    );
    expect(left.rows[0].n).toBe(0);
    expect(await rowCount("activity_events")).toBe(0);
  });

  it("demo seed prepares the Playwright test users, and unseed removes them", async () => {
    const adminId = crypto.randomUUID();
    const memberId = crypto.randomUUID();
    await db.insert(authUsers).values([
      { id: adminId, email: "Admin.Test@Example.com" },
      { id: memberId, email: "member.test@example.com" },
    ]);
    const real = await createTestUser(db);
    // The member already signed in once: an un-onboarded profile, and a pending request to a real user.
    await db.insert(profiles).values({ userId: memberId, username: "temp_member", displayName: "M", onboarded: false });
    await makeFriends(db, memberId, real.userId, "pending");

    const testUsers = testUserEmailsFromEnv({ TEST_ADMIN_EMAIL: "admin.test@example.com", TEST_MEMBER_EMAIL: "member.test@example.com" })!;
    const first = await seedDemo(db, { testUsers });
    expect(first.testUsers).toBe(2);
    expect(first.friendships).toBe(6); // every pair among demo1, demo2, admin, member
    const testAttempts = await db.execute<{ n: number }>(
      sql`select count(*)::int as n from attempts where user_id in (${adminId}::uuid, ${memberId}::uuid) group by user_id`,
    );
    expect(testAttempts.rows).toHaveLength(2); // a little history for each test user

    const rows = await db.select().from(profiles).where(inArray(profiles.userId, [adminId, memberId]));
    expect(Object.fromEntries(rows.map((r) => [r.username, r.onboarded]))).toEqual({ test_admin: true, test_member: true });

    const realFriends = await db
      .select()
      .from(friendships)
      .where(sql`${friendships.requesterId} = ${real.userId} or ${friendships.addresseeId} = ${real.userId}`);
    expect(realFriends.map((f) => f.status)).toEqual(["pending"]); // untouched

    const again = await seedDemo(db, { testUsers });
    expect(again).toMatchObject({ testUsers: 2, friendships: 0, attempts: 0, activityEvents: 0 });
    await expect(seedDemo(db, { testUsers: { ...testUsers, member: "nobody@example.com" } })).rejects.toThrow(/TEST_MEMBER_EMAIL/);

    // Unseed: an invite created by the test admin goes; the real user's invite and data stay.
    const expiresAt = new Date(Date.now() + 86_400_000);
    await db.insert(invites).values([
      { token: "by-test-admin", createdBy: adminId, expiresAt },
      { token: "by-real", createdBy: real.userId, expiresAt },
    ]);
    expect(await removeDemo(db, { testUsers })).toEqual({ demoUsers: 2, testProfiles: 2 });
    expect((await db.select().from(invites)).map((i) => i.token)).toEqual(["by-real"]);
    const profileIds = (await db.select({ id: profiles.userId }).from(profiles)).map((p) => p.id);
    expect(profileIds).toContain(real.userId);
    expect(profileIds).not.toContain(adminId);
    expect(profileIds).not.toContain(memberId);
    // The test accounts' auth users (with their passwords) are kept.
    expect(await db.select().from(authUsers).where(inArray(authUsers.id, [adminId, memberId]))).toHaveLength(2);
    expect(await rowCount("friendships")).toBe(0);
    const testRows = await db.execute<{ n: number }>(
      sql`select (select count(*) from attempts where user_id in (${adminId}::uuid, ${memberId}::uuid))
             + (select count(*) from activity_events where user_id in (${adminId}::uuid, ${memberId}::uuid))
             + (select count(*) from review_items where user_id in (${adminId}::uuid, ${memberId}::uuid)) as n`,
    );
    expect(Number(testRows.rows[0].n)).toBe(0);
  });

  it("requires --allow-demo and never runs in production", () => {
    const remote = "postgres://u:p@aws-0-ap-southeast-2.pooler.supabase.com:6543/postgres";
    const local = "postgres://u:p@localhost:5432/x";
    // The flag is required on every run, local or remote; an env var is not enough.
    expect(demoSeedBlockReason({ DATABASE_URL: local })).toMatch(/--allow-demo/);
    expect(demoSeedBlockReason({ DATABASE_URL: remote, ALLOW_DEMO_SEED: "1" })).toMatch(/--allow-demo/);
    expect(demoSeedBlockReason({ DATABASE_URL: remote }, ["--allow-demo"])).toBeNull();
    expect(demoSeedBlockReason({ DATABASE_URL: local }, ["--allow-demo"])).toBeNull();
    // Production always refuses, even with the flag.
    expect(demoSeedBlockReason({ NODE_ENV: "production", DATABASE_URL: local }, ["--allow-demo"])).toMatch(/production/);
    expect(demoSeedBlockReason({ VERCEL_ENV: "production", DATABASE_URL: remote }, ["--allow-demo"])).toMatch(/production/);
    expect(demoSeedBlockReason({ NODE_ENV: "production", DATABASE_URL: local }, ["--remove"])).toMatch(/production/);
    // Removing demo data doesn't need the flag (outside production).
    expect(demoSeedBlockReason({ DATABASE_URL: remote }, ["--remove"])).toBeNull();
    expect(demoSeedBlockReason({}, ["--allow-demo"])).toMatch(/not set/);
  });
});
