import { config } from "dotenv";
import { sql as dsql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import { describe, expect, it } from "vitest";
import { createLimiter, createSql, POOL_DEFAULTS } from "./client";

config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("createLimiter", () => {
  it("never runs more than the limit at once and runs everything", async () => {
    const limiter = createLimiter(3);
    let running = 0;
    let peak = 0;
    const results = await Promise.all(
      Array.from({ length: 25 }, (_, i) =>
        limiter.run(async () => {
          running++;
          peak = Math.max(peak, running);
          await sleep(1 + (i % 4));
          running--;
          return i;
        }),
      ),
    );
    expect(peak).toBe(3);
    expect(results).toEqual(Array.from({ length: 25 }, (_, i) => i));
    expect(limiter.active).toBe(0);
    expect(limiter.pending).toBe(0);
  });

  it("starts waiting tasks in FIFO order", async () => {
    const limiter = createLimiter(1);
    const order: number[] = [];
    await Promise.all([1, 2, 3, 4].map((n) => limiter.run(async () => order.push(n))));
    expect(order).toEqual([1, 2, 3, 4]);
  });

  it("frees the slot when a task throws", async () => {
    const limiter = createLimiter(1);
    await expect(limiter.run(() => Promise.reject(new Error("boom")))).rejects.toThrow("boom");
    await expect(limiter.run(() => "ok")).resolves.toBe("ok");
    expect(limiter.active).toBe(0);
  });

  it("rejects a non-positive limit", () => {
    expect(() => createLimiter(0)).toThrow();
  });
});

it("uses defaults suited to the transaction pooler", () => {
  expect(POOL_DEFAULTS).toMatchObject({ prepare: false, max: 5 });
  expect(POOL_DEFAULTS.idle_timeout).toBeGreaterThan(0);
  expect(POOL_DEFAULTS.connect_timeout).toBeGreaterThan(0);
});

// Runs against the real database when DATABASE_URL is configured (locally via .env.local);
// skipped in CI. This is the burst that used to wedge the pool through the transaction pooler:
// 8 queries on max 5 lost queries, and later bursts lost every query.
describe.skipIf(!process.env.DATABASE_URL)("shared client under a burst (real DB)", () => {
  it(
    "resolves every query in repeated bursts larger than the pool",
    async () => {
      const client = createSql(process.env.DATABASE_URL!);
      const db = drizzle(client);
      try {
        for (const n of [8, 20, 50]) {
          const burst = Promise.all([
            ...Array.from({ length: n }, (_, i) => db.execute(dsql`select ${i}::int as i`)),
            ...Array.from({ length: 3 }, () =>
              db.transaction(async (tx) => {
                await tx.execute(dsql`select 1`);
                return tx.execute(dsql`select 2 as two`);
              }),
            ),
            client`select ${n}::int as n, ${client`'fragment'`} as f`,
          ]);
          const timeout = sleep(15_000).then(() => "timeout" as const);
          const result = await Promise.race([burst, timeout]);
          expect(result, `burst of ${n} hung`).not.toBe("timeout");
          expect((result as unknown[]).length).toBe(n + 4);
        }
      } finally {
        await client.end({ timeout: 5 });
      }
    },
    60_000,
  );
});
