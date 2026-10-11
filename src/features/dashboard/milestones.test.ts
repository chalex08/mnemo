import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db", async () => (await import("@/test/db")).createDbModule());

import { db } from "@/db";
import { activityEvents } from "@/db/schema";
import { recordActivity } from "@/lib/activity";
import { createTestUser, resetDb } from "@/test/db";
import { and, eq } from "drizzle-orm";
import { postStreakMilestone } from "./milestones";

beforeEach(async () => {
  await resetDb(db);
});
afterEach(() => {
  vi.restoreAllMocks();
});

async function postedDays(userId: string) {
  const rows = await db
    .select({ payload: activityEvents.payload })
    .from(activityEvents)
    .where(and(eq(activityEvents.userId, userId), eq(activityEvents.type, "streak_milestone")));
  return rows.map((r) => r.payload.days).sort();
}

describe("postStreakMilestone", () => {
  it("posts nothing below 7 days", async () => {
    const u = await createTestUser(db);
    expect(await postStreakMilestone(u.userId, 6)).toBeNull();
    expect(await postedDays(u.userId)).toEqual([]);
  });

  it("posts each milestone once", async () => {
    const u = await createTestUser(db);
    expect(await postStreakMilestone(u.userId, 7)).toBe(7);
    expect(await postStreakMilestone(u.userId, 7)).toBeNull();
    expect(await postStreakMilestone(u.userId, 8)).toBeNull();
    expect(await postStreakMilestone(u.userId, 30)).toBe(30);
    expect(await postStreakMilestone(u.userId, 100)).toBe(100);
    expect(await postStreakMilestone(u.userId, 101)).toBeNull();
    expect(await postedDays(u.userId)).toEqual([100, 30, 7]);
  });

  it("jumps straight to the highest milestone and never back-fills", async () => {
    const u = await createTestUser(db);
    const other = await createTestUser(db);
    await recordActivity(other.userId, "streak_milestone", { days: 30 }); // other users don't count
    expect(await postStreakMilestone(u.userId, 31)).toBe(30);
    expect(await postStreakMilestone(u.userId, 35)).toBeNull();
    expect(await postStreakMilestone(u.userId, 7)).toBeNull();
    expect(await postedDays(u.userId)).toEqual([30]);
  });

  it("is best-effort on failure", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await postStreakMilestone("not-a-uuid", 7)).toBeNull();
    expect(spy).toHaveBeenCalled();
  });
});
