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

const CARD_COLUMNS = [
  "due",
  "stability",
  "difficulty",
  "elapsed_days",
  "scheduled_days",
  "learning_steps",
  "reps",
  "lapses",
  "state",
  "last_review",
] as const;

export type TemplateItemSnapshot = { id: string } & Record<(typeof CARD_COLUMNS)[number], unknown>;

/** The user's template card for the pattern + language as it is now (null if none), to restore later. */
export async function snapshotTemplateItem(
  sql: Sql,
  userId: string,
  patternId: string,
  language: string,
): Promise<TemplateItemSnapshot | null> {
  const [row] = await sql<TemplateItemSnapshot[]>`
    select id, ${sql(CARD_COLUMNS as unknown as string[])} from review_items
    where user_id = ${userId} and item_type = 'template' and ref_id = ${patternId} and language = ${language}`;
  return row ?? null;
}

/**
 * Removes what a drill test created after `since`: its template drills (and their feed events),
 * the template review item if it didn't exist before the test (logs cascade) — or, if it did
 * (`before`), puts its FSRS state back and deletes the review logs added since — and exactly the
 * study sessions it started (`sessionIds`, see captureStudySessions).
 * Each spec drills its own pattern and each project its own language, so nothing here can belong
 * to a concurrently running test.
 */
export async function cleanupDrillData(
  sql: Sql,
  opts: {
    userId: string;
    patternId: string;
    language: string;
    since: Date;
    before: TemplateItemSnapshot | null;
    sessionIds: string[];
  },
) {
  const { userId, patternId, language, since, before, sessionIds } = opts;
  const drills = await sql<{ id: string }[]>`
    delete from template_drills
    where user_id = ${userId} and pattern_id = ${patternId} and language = ${language} and created_at >= ${since}
    returning id`;
  if (drills.length) {
    const ids = drills.map((d) => d.id);
    await sql`delete from activity_events where user_id = ${userId} and payload->>'drillId' in ${sql(ids)}`;
  }
  if (!before) {
    await sql`
      delete from review_items
      where user_id = ${userId} and item_type = 'template' and ref_id = ${patternId} and language = ${language}`;
  } else {
    const { id, ...card } = before;
    await sql`delete from review_logs where review_item_id = ${id} and reviewed_at >= ${since}`;
    await sql`update review_items set ${sql(card as Record<string, unknown>, ...(CARD_COLUMNS as unknown as string[]))} where id = ${id}`;
  }
  if (sessionIds.length > 0) {
    await sql`delete from study_sessions where user_id = ${userId} and id in ${sql(sessionIds)}`;
  }
}
