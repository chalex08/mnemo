import { createSql, type Sql as PgSql } from "../../src/db/client";

/**
 * Direct DB access for the sprints / flashcards / mock e2e specs, used ONLY to clean up rows a
 * test created. The DB is shared with other sessions' tests running in parallel, so every
 * cleanup is scoped to rows owned by these features (never profiles or friendships) and to a
 * test's own ids or start time.
 *
 * Requires DATABASE_URL (loaded from .env.local by playwright.config.ts).
 */
let client: PgSql | null = null;

export function testDb(): PgSql {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL must be set in .env.local for e2e cleanup");
  client ??= createSql(url, { max: 2 });
  return client;
}

export async function closeTestDb(): Promise<void> {
  await client?.end();
  client = null;
}

/** Profile id of a seeded test account (`test_admin` / `test_member`). */
export async function profileId(username: "test_admin" | "test_member"): Promise<string> {
  const [row] = await testDb()`select user_id from profiles where username = ${username}`;
  if (!row) throw new Error(`profile ${username} not found — run npm run db:seed:demo once`);
  return row.user_id as string;
}

/** Study sessions of `kind` this user started at or after `since`. */
export async function deleteStudySessions(userId: string, kind: "sprint" | "mock" | "review", since: Date) {
  await testDb()`delete from study_sessions where user_id = ${userId} and kind = ${kind} and started_at >= ${since}`;
}

/** Activity events of `type` this user posted at or after `since`. */
export async function deleteActivity(userId: string, type: "sprint_completed" | "mock_completed", since: Date) {
  await testDb()`delete from activity_events where user_id = ${userId} and type = ${type} and created_at >= ${since}`;
}
