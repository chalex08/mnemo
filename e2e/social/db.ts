/**
 * Direct DB access for the social e2e specs: create throwaway data with unique ids and remove it
 * afterwards. Never touches the demo/test users' profiles or their friendships with each other.
 *
 *   const db = socialDb();
 *   const temp = await db.createTempMember("friendme");   // auth user + onboarded profile
 *   ...
 *   await db.cleanup();                                     // deletes everything this instance created
 */
import { config } from "dotenv";
import { createSql, type Sql as PgSql } from "../../src/db/client";

config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });

export type TempMember = { userId: string; username: string; displayName: string };

export function uniqueTag(prefix: string) {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function socialDb() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL must be set for the social e2e specs");
  // Reconnects lazily: Playwright may run a file's beforeAll again in the same worker after afterAll's cleanup().
  let conn: PgSql | null = null;
  const db = () => (conn ??= createSql(url, { max: 1, onnotice: () => {} }));
  const tempUserIds: string[] = [];
  const tempProblemIds: string[] = [];
  const eventIds: string[] = [];
  const sessionIds: string[] = [];

  return {
    get sql() {
      return db();
    },

    async userId(username: string): Promise<string> {
      const [row] = await db()<{ user_id: string }[]>`select user_id from profiles where username = ${username}`;
      if (!row) throw new Error(`profile ${username} not found — run npm run db:seed:demo`);
      return row.user_id;
    },

    /** An onboarded member nobody is friends with. Removed (with everything it owns) by cleanup(). */
    async createTempMember(prefix = "e2e"): Promise<TempMember> {
      const userId = crypto.randomUUID();
      const username = uniqueTag(prefix).toLowerCase().slice(0, 30);
      const displayName = `E2E ${username}`;
      await db()`insert into auth.users (id, email) values (${userId}, ${`${username}@e2e.mnemo.local`})`;
      tempUserIds.push(userId);
      await db()`insert into profiles (user_id, username, display_name, onboarded) values (${userId}, ${username}, ${displayName}, true)`;
      return { userId, username, displayName };
    },

    /** A throwaway problem (attempts/challenges on it cascade away in cleanup()). */
    async createTempProblem(prefix = "e2e-social"): Promise<{ id: string; slug: string; title: string }> {
      const slug = uniqueTag(prefix).toLowerCase().replace(/_/g, "-");
      const title = `E2E ${slug}`;
      const [row] = await db()<{ id: string }[]>`
        insert into problems (slug, title, url, difficulty, summary)
        values (${slug}, ${title}, ${`https://example.com/${slug}`}, 'easy', 'Temporary problem for e2e tests')
        returning id`;
      tempProblemIds.push(row.id);
      return { id: row.id, slug, title };
    },

    async insertAttempt(opts: {
      userId: string;
      problemId: string;
      language: "cpp" | "python";
      outcome: "solved_clean" | "solved_hints" | "read_solution" | "failed";
      durationSeconds: number;
    }): Promise<string> {
      const [row] = await db()<{ id: string }[]>`
        insert into attempts (user_id, problem_id, language, outcome, duration_seconds, code)
        values (${opts.userId}, ${opts.problemId}, ${opts.language}, ${opts.outcome}, ${opts.durationSeconds}, '// e2e')
        returning id`;
      return row.id;
    },

    async insertEvent(userId: string, type: string, payload: Record<string, unknown>): Promise<string> {
      const [row] = await db()<{ id: string }[]>`
        insert into activity_events (user_id, type, payload) values (${userId}, ${type}, ${db().json(payload as never)})
        returning id`;
      eventIds.push(row.id);
      return row.id;
    },

    /** Status of the challenge to `toUserId` on a temp problem. */
    async challengeStatus(problemId: string, toUserId: string): Promise<string | undefined> {
      const [row] = await db()<{ status: string }[]>`
        select status from challenges where problem_id = ${problemId} and to_user_id = ${toUserId}`;
      return row?.status;
    },

    /** Study sessions started by pages under test (fill with captureStudySessions); deleted by cleanup(). */
    sessionIds,

    /** Tracks events created by the app during a test (e.g. challenge_sent) so cleanup() removes them. */
    trackEvents(ids: string[]) {
      eventIds.push(...ids);
    },

    async cleanup() {
      const sql = db();
      if (tempProblemIds.length) {
        // Events about temp problems (challenge_sent / challenge_completed / problem_solved).
        await sql`delete from activity_events where payload->>'problemId' in ${sql(tempProblemIds)}`;
        // Review cards the real attempt flow created (no FK to problems; logs cascade).
        await sql`delete from review_items where item_type = 'problem' and ref_id in ${sql(tempProblemIds)}`;
        await sql`delete from problems where id in ${sql(tempProblemIds)}`;
      }
      if (eventIds.length) await sql`delete from activity_events where id in ${sql(eventIds)}`;
      if (sessionIds.length) await sql`delete from study_sessions where id in ${sql(sessionIds)}`;
      if (tempUserIds.length) await sql`delete from auth.users where id in ${sql(tempUserIds)}`;
      tempUserIds.length = 0;
      tempProblemIds.length = 0;
      eventIds.length = 0;
      sessionIds.length = 0;
      await sql.end();
      conn = null;
    },
  };
}
