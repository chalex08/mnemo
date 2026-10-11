import { createSql, type Sql as PgSql } from "../src/db/client";

/**
 * DB fixtures for the /today and /dashboard specs. Other sessions run tests against the same
 * database at the same time, so every helper creates rows with unique identifiers and the
 * returned cleanup deletes exactly those rows. Profiles and friendships are never touched.
 * Needs DATABASE_URL (loaded from .env.local by playwright.config.ts).
 */

let client: PgSql | null = null;

export function sql(): PgSql {
  if (!client) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL must be set in .env.local for the e2e fixtures");
    client = createSql(url, { max: 2 });
  }
  return client;
}

export async function closeSql(): Promise<void> {
  await client?.end({ timeout: 5 });
  client = null;
}

export function uniqueTag(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export async function userIdFor(username: "test_member" | "test_admin"): Promise<string> {
  const [row] = await sql()<{ user_id: string }[]>`select user_id from profiles where username = ${username}`;
  if (!row) throw new Error(`${username} has no profile — the demo seed must have run`);
  return row.user_id;
}

/** A due-long-ago review item (review state, so the new-card cap doesn't hide it). */
async function insertDueItem(userId: string, itemType: "flashcard" | "recognition", refId: string): Promise<string> {
  const [row] = await sql()<{ id: string }[]>`
    insert into review_items (user_id, item_type, ref_id, language, due, stability, difficulty, scheduled_days, reps, state, last_review)
    values (${userId}, ${itemType}, ${refId}, null, '2000-01-01T00:00:00Z', 3, 5, 3, 2, 2, '1999-12-29T00:00:00Z')
    returning id`;
  return row.id;
}

async function deleteReviewItem(reviewItemId: string): Promise<void> {
  // review_logs cascade from review_items.
  await sql()`delete from review_items where id = ${reviewItemId}`;
}

/** A private flashcard owned by the user, due for review. */
export async function createDueFlashcard(userId: string) {
  const tag = uniqueTag("e2e-card");
  const front = `What does ${tag} mean?`;
  const back = `Answer for ${tag}`;
  const [card] = await sql()<{ id: string }[]>`
    insert into flashcards (deck, language, front, back, created_by)
    values ('trigger', null, ${front}, ${back}, ${userId}) returning id`;
  const reviewItemId = await insertDueItem(userId, "flashcard", card.id);
  return {
    front,
    back,
    flashcardId: card.id,
    reviewItemId,
    cleanup: async () => {
      await deleteReviewItem(reviewItemId);
      await sql()`delete from flashcards where id = ${card.id}`;
    },
  };
}

/** The first pattern in learning order (seeded content). */
export async function firstPattern() {
  const [row] = await sql()<{ id: string; slug: string; name: string }[]>`
    select id, slug, name from patterns order by order_index, slug limit 1`;
  if (!row) throw new Error("No patterns — run npm run db:seed");
  return row;
}

/** A recognition item answered by the first pattern, due for review. */
export async function createDueRecognition(userId: string) {
  const pattern = await firstPattern();
  const summary = `Scenario ${uniqueTag("e2e-recog")}: pick the pattern for this made-up task.`;
  const [item] = await sql()<{ id: string }[]>`
    insert into recognition_items (summary, answer_pattern_id, answer_data_structure, answer_complexity)
    values (${summary}, ${pattern.id}, 'Array', 'O(n)') returning id`;
  const reviewItemId = await insertDueItem(userId, "recognition", item.id);
  return {
    summary,
    pattern,
    itemId: item.id,
    reviewItemId,
    cleanup: async () => {
      await deleteReviewItem(reviewItemId);
      // recognition_attempts cascade from recognition_items.
      await sql()`delete from recognition_items where id = ${item.id}`;
    },
  };
}

/** A pending challenge from `fromUserId` to `toUserId` on any problem. */
export async function createPendingChallenge(fromUserId: string, toUserId: string) {
  const message = uniqueTag("e2e-challenge");
  const [problem] = await sql()<{ id: string }[]>`select id from problems order by slug limit 1`;
  if (!problem) throw new Error("No problems — run npm run db:seed");
  const [row] = await sql()<{ id: string }[]>`
    insert into challenges (from_user_id, to_user_id, problem_id, language, message, status)
    values (${fromUserId}, ${toUserId}, ${problem.id}, null, ${message}, 'pending') returning id`;
  return {
    challengeId: row.id,
    cleanup: async () => {
      await sql()`delete from challenges where id = ${row.id}`;
    },
  };
}
