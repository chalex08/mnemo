import postgres from "postgres";

/**
 * Direct-DB helpers for e2e/problem-detail.spec.ts. Uses DATABASE_URL from .env.local
 * (loaded by playwright.config.ts). Everything is scoped to one throwaway problem so tests
 * never touch seeded problems or the shared test users' profiles/friendships/settings.
 */
export type ThrowawayProblem = { id: string; slug: string; title: string; url: string; patternName: string };

export function connect() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL must be set in .env.local for e2e/problems-db.ts");
  return postgres(url, { prepare: false, max: 1, onnotice: () => {} });
}

export type Sql = ReturnType<typeof connect>;

/** Inserts a unique problem linked to an existing pattern. */
export async function createThrowawayProblem(sql: Sql): Promise<ThrowawayProblem> {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const slug = `e2e-problem-${suffix}`;
  const title = `E2E Problem ${suffix}`;
  const url = `https://leetcode.com/problems/${slug}/`;
  const [pattern] = await sql<{ id: string; name: string }[]>`
    select id, name from patterns order by order_index asc limit 1`;
  if (!pattern) throw new Error("No patterns in the database — run npm run db:seed");
  const [row] = await sql<{ id: string }[]>`
    insert into problems (slug, title, url, difficulty, lists, summary)
    values (${slug}, ${title}, ${url}, 'easy', '[]'::jsonb, 'Throwaway problem created by an e2e test.')
    returning id`;
  await sql`insert into problem_patterns (problem_id, pattern_id) values (${row.id}, ${pattern.id})`;
  return { id: row.id, slug, title, url, patternName: pattern.name };
}

export async function getProfile(sql: Sql, username: string) {
  const [row] = await sql<{ userId: string; displayName: string }[]>`
    select user_id as "userId", display_name as "displayName" from profiles where username = ${username}`;
  if (!row) throw new Error(`Profile ${username} not found — run npm run db:seed:demo`);
  return row;
}

/** share_solutions_with_friends (a missing settings row means the default, true). Read-only. */
export async function sharesSolutions(sql: Sql, userId: string): Promise<boolean> {
  const [row] = await sql<{ share: boolean }[]>`
    select share_solutions_with_friends as share from user_settings where user_id = ${userId}`;
  return row ? row.share : true;
}

export async function insertSolvedAttempt(
  sql: Sql,
  opts: { userId: string; problemId: string; language: "cpp" | "python"; code: string; keyInsight: string },
): Promise<string> {
  const [row] = await sql<{ id: string }[]>`
    insert into attempts (user_id, problem_id, language, started_at, duration_seconds, outcome, code, key_insight)
    values (${opts.userId}, ${opts.problemId}, ${opts.language}, now() - interval '1 hour', 600, 'solved_clean',
            ${opts.code}, ${opts.keyInsight})
    returning id`;
  return row.id;
}

/**
 * Removes everything tied to the throwaway problem: mistakes of its attempts, attempts,
 * review items/logs, activity events, the given study sessions (by id) and the problem.
 * `fallbackSessions` (pass it only when some session ids couldn't be captured) deletes the test
 * users' review/new_problem sessions started in the test window.
 */
export async function cleanupProblem(
  sql: Sql,
  problemId: string,
  opts: { sessionIds: string[]; fallbackSessions?: { userIds: string[]; since: Date } },
) {
  await sql`delete from mistakes where attempt_id in (select id from attempts where problem_id = ${problemId})`;
  await sql`delete from challenges where problem_id = ${problemId}`;
  await sql`delete from attempts where problem_id = ${problemId}`;
  await sql`delete from review_items where ref_id = ${problemId}`; // review_logs cascade
  await sql`delete from activity_events where payload->>'problemId' = ${problemId}`;
  if (opts.sessionIds.length > 0) {
    await sql`delete from study_sessions where id in ${sql(opts.sessionIds)}`;
  }
  if (opts.fallbackSessions && opts.fallbackSessions.userIds.length > 0) {
    await sql`
      delete from study_sessions
      where user_id in ${sql(opts.fallbackSessions.userIds)}
        and started_at >= ${opts.fallbackSessions.since}
        and kind in ('review', 'new_problem')`;
  }
  await sql`delete from problems where id = ${problemId}`;
}
