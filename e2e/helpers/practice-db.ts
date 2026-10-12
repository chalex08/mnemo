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

/**
 * Exactly these study sessions of the user (ids from captureStudySessions). Never "everything since
 * the test started": parallel specs start sessions of the same kind for the same account.
 */
export async function deleteStudySessionsById(userId: string, ids: string[]) {
  if (ids.length === 0) return;
  const sql = testDb();
  await sql`delete from study_sessions where user_id = ${userId} and id in ${sql(ids)}`;
}

/** The mock_completed events posted for these mock sessions. */
export async function deleteMockActivity(userId: string, mockIds: string[]) {
  if (mockIds.length === 0) return;
  const sql = testDb();
  await sql`
    delete from activity_events
    where user_id = ${userId} and type = 'mock_completed' and payload->>'mockSessionId' in ${sql(mockIds)}`;
}
