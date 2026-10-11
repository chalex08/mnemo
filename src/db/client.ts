/**
 * The one postgres-js connection setup for Mnemo: the app (`@/db`), the seed scripts and the e2e
 * helpers all build their client here. Not server-only, so scripts and tests can import it; app code
 * should import `db` from "@/db" instead.
 *
 * Why the limiter: DATABASE_URL points at the Supabase transaction pooler (Supavisor, port 6543).
 * When every connection in the pool is busy, postgres-js pipelines the next query onto a busy
 * connection (even with `max_pipeline: 1`). Supavisor in transaction mode can hand the server
 * connection to another client between pipelined queries, so the pipelined query never gets an
 * answer and that connection is wedged for good. A burst of 8 queries on `max: 5` was enough
 * (see CR-PAT-2, CR-R05, CR-501, CR-S04). Capping in-flight queries and transactions at `max`
 * means a query only ever goes to an idle connection, so nothing is pipelined.
 */
import postgres from "postgres";

export type Sql = ReturnType<typeof postgres>;
type Options = NonNullable<Parameters<typeof postgres>[1]>;

/** Defaults suited to the Supabase transaction pooler on serverless. */
export const POOL_DEFAULTS = {
  prepare: false, // the transaction pooler doesn't support prepared statements
  max: 5, // per process; each Vercel instance has its own pool
  idle_timeout: 20, // seconds; release idle sockets before the pooler drops them
  max_lifetime: 60 * 30, // seconds; recycle long-lived connections
  connect_timeout: 10, // seconds; fail fast instead of hanging when the pooler is unreachable
} satisfies Options;

/** A FIFO semaphore: at most `limit` tasks run at once. */
export function createLimiter(limit: number) {
  if (!Number.isInteger(limit) || limit < 1) throw new Error(`Invalid limit: ${limit}`);
  let active = 0;
  const waiting: (() => void)[] = [];

  return {
    get active() {
      return active;
    },
    get pending() {
      return waiting.length;
    },
    async run<T>(task: () => PromiseLike<T> | T): Promise<T> {
      if (active >= limit) await new Promise<void>((resolve) => waiting.push(resolve));
      else active++;
      try {
        return await task();
      } finally {
        // Hand the slot straight to the next waiter (active stays the same) or free it.
        const next = waiting.shift();
        if (next) next();
        else active--;
      }
    },
  };
}

/**
 * Wraps a postgres-js client so that no more than `limit` queries or transactions are in flight.
 *
 * Queries keep their real postgres-js `Query` objects (so fragments, `.values()`, `.raw()` and
 * `.execute()` work as usual); only the moment a query is handed to the pool is gated, and its slot
 * is freed when it settles. `begin()` holds one slot until the transaction ends; the queries inside
 * it run on the transaction's own connection and aren't counted again. Don't call the outer client
 * from inside a transaction callback: with every slot held by such transactions it would wait forever.
 * Cursors and `reserve()` aren't used in Mnemo and aren't supported here.
 */
export function limitConcurrency(sql: Sql, limit: number): Sql {
  const limiter = createLimiter(limit);

  type Dispatch = ((query: object) => void) & { debug?: unknown };
  type Pending = Promise<unknown> & { handler?: Dispatch; executed?: boolean };

  function gate<T>(result: T): T {
    const query = result as Pending;
    if (!(query instanceof Promise) || typeof query.handler !== "function" || query.executed) {
      return result;
    }
    const dispatch = query.handler;
    const gated: Dispatch = (q) => {
      void limiter
        .run(() => {
          dispatch(q);
          // Promise.prototype.then (not Query#then, which would re-run the query).
          return new Promise<void>((done) => Promise.prototype.then.call(q, done, done));
        })
        .catch(() => {});
    };
    gated.debug = dispatch.debug;
    query.handler = gated;
    return result;
  }

  return new Proxy(sql, {
    // sql`select …` returns a Query; sql(identifier) / sql(rows) helpers don't and pass through.
    apply(target, thisArg, args: unknown[]) {
      return gate(Reflect.apply(target, thisArg, args));
    },
    get(target, prop, receiver) {
      if (prop === "unsafe") {
        return (...args: Parameters<Sql["unsafe"]>) => gate(target.unsafe(...args));
      }
      if (prop === "begin") {
        return (...args: unknown[]) =>
          limiter.run(() => (target.begin as (...a: unknown[]) => Promise<unknown>)(...args));
      }
      return Reflect.get(target, prop, receiver);
    },
  });
}

/**
 * Creates a limited postgres-js client. `overrides` can change any option (e.g. `max: 1` for a
 * one-off script); the in-flight limit always follows `max`.
 */
export function createSql(url: string, overrides: Options = {}): Sql {
  const options = { ...POOL_DEFAULTS, ...overrides };
  return limitConcurrency(postgres(url, options), options.max ?? POOL_DEFAULTS.max);
}
