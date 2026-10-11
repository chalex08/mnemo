/**
 * Caps how many social queries are in flight at once. Server-only.
 *
 * Why: the shared postgres-js client (src/db/index.ts) has `max: 5`. With more than 5 queries in
 * flight, postgres-js pipelines extra queries onto busy connections, and through the Supabase
 * transaction pooler some of those never return (reproduced: 12 parallel drizzle selects with
 * max 5 → 2 hang; max 20 → all done in ~90 ms). See docs/CHANGE_REQUESTS.md CR-S04.
 * Until the client is fixed, every parallel fan-out in the social feature goes through `limitDb`.
 *
 * Only wrap LEAF queries (a single drizzle builder), never a function that itself calls
 * `limitDb`, or nested waits could deadlock.
 *
 *   const [a, b] = await Promise.all([limitDb(() => db.select()...), limitDb(() => db.select()...)]);
 */
import "server-only";

const MAX_IN_FLIGHT = 3;
let active = 0;
const waiting: (() => void)[] = [];

export async function limitDb<T>(query: () => PromiseLike<T>): Promise<T> {
  // A released slot is handed straight to the next waiter, so `active` never exceeds the cap.
  if (active >= MAX_IN_FLIGHT) await new Promise<void>((resolve) => waiting.push(resolve));
  else active++;
  try {
    return await query();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else active--;
  }
}
