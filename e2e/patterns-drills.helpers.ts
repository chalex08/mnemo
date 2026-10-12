/**
 * DB helpers for the patterns/drills e2e specs: find the test account and clean up exactly what a
 * test created (template drills, the template review item + logs, drill study sessions). The
 * shared demo/test profiles and friendships are never touched.
 */
import { createSql } from "../src/db/client";

export function testDb() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL must be set in .env.local for e2e cleanup");
  return createSql(url, { max: 1 });
}

type Sql = ReturnType<typeof testDb>;

export async function userIdFor(sql: Sql, username: string): Promise<string> {
  const [row] = await sql<{ user_id: string }[]>`select user_id from profiles where username = ${username}`;
  if (!row) throw new Error(`profile ${username} not found — run npm run db:seed:demo once`);
  return row.user_id;
}

export async function patternIdFor(sql: Sql, slug: string): Promise<string> {
  const [row] = await sql<{ id: string }[]>`select id from patterns where slug = ${slug}`;
  if (!row) throw new Error(`pattern ${slug} not found — run npm run db:seed`);
  return row.id;
}

export async function templateItemExists(sql: Sql, userId: string, patternId: string, language: string) {
  const rows = await sql`
    select 1 from review_items
    where user_id = ${userId} and item_type = 'template' and ref_id = ${patternId} and language = ${language}`;
  return rows.length > 0;
}

/**
 * Removes what a drill test created after `since`: its template drills (and their feed events),
 * the template review item only if it didn't exist before the test (`hadItem` false; logs
 * cascade), and exactly the study sessions it started (`sessionIds`, see captureStudySessions).
 * Each spec drills its own pattern and each project its own language, so nothing here can belong
 * to a concurrently running test.
 */
export async function cleanupDrillData(
  sql: Sql,
  opts: { userId: string; patternId: string; language: string; since: Date; hadItem: boolean; sessionIds: string[] },
) {
  const { userId, patternId, language, since, hadItem, sessionIds } = opts;
  const drills = await sql<{ id: string }[]>`
    delete from template_drills
    where user_id = ${userId} and pattern_id = ${patternId} and language = ${language} and created_at >= ${since}
    returning id`;
  if (drills.length) {
    const ids = drills.map((d) => d.id);
    await sql`delete from activity_events where user_id = ${userId} and payload->>'drillId' in ${sql(ids)}`;
  }
  if (!hadItem) {
    await sql`
      delete from review_items
      where user_id = ${userId} and item_type = 'template' and ref_id = ${patternId} and language = ${language}`;
  }
  if (sessionIds.length > 0) {
    await sql`delete from study_sessions where user_id = ${userId} and id in ${sql(sessionIds)}`;
  }
}
