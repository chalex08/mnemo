import { describe, expect, it } from "vitest";
import { limitDb } from "./db-limit";

describe("limitDb", () => {
  it("never runs more than 3 queries at once and runs them all", async () => {
    let active = 0;
    let peak = 0;
    const query = (i: number) => async () => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 5));
      active--;
      return i;
    };
    const results = await Promise.all(Array.from({ length: 12 }, (_, i) => limitDb(query(i))));
    expect(results).toEqual(Array.from({ length: 12 }, (_, i) => i));
    expect(peak).toBe(3);
  });

  it("releases the slot when a query throws", async () => {
    await expect(Promise.all([1, 2, 3, 4].map(() => limitDb(async () => Promise.reject(new Error("x")))))).rejects.toThrow("x");
    expect(await Promise.all([1, 2, 3, 4].map((i) => limitDb(async () => i)))).toEqual([1, 2, 3, 4]);
  });
});
