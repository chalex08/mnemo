/**
 * In-memory Postgres (PGlite) for unit tests, migrated with the real ./drizzle SQL.
 *
 * Usage in a test file:
 *   vi.mock("@/db", async () => (await import("@/test/db")).createDbModule());
 *   import { db } from "@/db";
 *   import { createTestUser, resetDb } from "@/test/db";
 *   beforeEach(() => resetDb(db));
 */
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as schema from "@/db/schema";

export type TestDb = Awaited<ReturnType<typeof createTestDb>>;

/** Boots PGlite, creates a minimal Supabase-like `auth.users` and applies all migrations. */
export async function createTestDb() {
  const client = new PGlite();
  await client.exec(`
    create schema if not exists auth;
    create table if not exists auth.users (id uuid primary key, email text);
  `);
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: path.resolve(process.cwd(), "drizzle") });
  return db;
}

/** Factory for `vi.mock("@/db", ...)`: same shape as src/db/index.ts. */
export async function createDbModule() {
  const db = await createTestDb();
  return { db, schema };
}

/** Deletes all rows (auth users cascade to every per-user table; content tables truncated too). */
export async function resetDb(db: unknown) {
  const d = db as TestDb;
  await d.execute(sql`truncate auth.users, patterns, problems cascade`);
}

let userCounter = 0;

/** Creates an auth user + onboarded profile. Returns the profile row. */
export async function createTestUser(
  db: unknown,
  overrides: Partial<typeof schema.profiles.$inferInsert> = {},
) {
  const d = db as TestDb;
  userCounter += 1;
  const userId = overrides.userId ?? crypto.randomUUID();
  const username = overrides.username ?? `user${userCounter}_${userId.slice(0, 6)}`;
  await d.insert(schema.authUsers).values({ id: userId, email: `${username}@test.local` });
  const [profile] = await d
    .insert(schema.profiles)
    .values({ displayName: username, onboarded: true, ...overrides, userId, username })
    .returning();
  return profile;
}

/** Inserts an accepted friendship between two users. */
export async function makeFriends(db: unknown, a: string, b: string, status: "accepted" | "pending" | "declined" = "accepted") {
  const d = db as TestDb;
  await d.insert(schema.friendships).values({ requesterId: a, addresseeId: b, status });
}

/** Inserts a minimal pattern and returns it. */
export async function createTestPattern(db: unknown, slug = `pattern-${crypto.randomUUID().slice(0, 8)}`) {
  const d = db as TestDb;
  const [row] = await d
    .insert(schema.patterns)
    .values({ slug, name: slug, category: "test", summary: "test pattern" })
    .returning();
  return row;
}

/** Inserts a minimal problem and returns it. */
export async function createTestProblem(db: unknown, slug = `problem-${crypto.randomUUID().slice(0, 8)}`) {
  const d = db as TestDb;
  const [row] = await d
    .insert(schema.problems)
    .values({ slug, title: slug, url: `https://example.com/${slug}`, difficulty: "easy" })
    .returning();
  return row;
}
