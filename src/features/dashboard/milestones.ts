/**
 * Streak milestone posting (7 / 30 / 100 days). Server-only.
 * Each milestone is posted at most once per user, ever (see milestonesToPost in ./stats-core.ts).
 */
import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { activityEvents } from "@/db/schema";
import { recordActivityOnce } from "@/lib/activity";
import { milestonesToPost } from "./stats-core";

/**
 * Posts a `streak_milestone` activity event if `currentStreak` reached a milestone that hasn't been
 * posted yet. Returns the posted days, or null. Best-effort: never throws. Safe under concurrent
 * calls (/today and /dashboard both run it): a unique index makes the insert post at most once.
 */
export async function postStreakMilestone(userId: string, currentStreak: number): Promise<number | null> {
  try {
    const rows = await db
      .select({ days: sql<string | null>`${activityEvents.payload}->>'days'` })
      .from(activityEvents)
      .where(and(eq(activityEvents.userId, userId), eq(activityEvents.type, "streak_milestone")));
    const posted = rows.map((r) => Number(r.days)).filter((d) => Number.isFinite(d));
    const days = milestonesToPost(currentStreak, posted);
    if (days === null) return null;
    return (await recordActivityOnce(userId, "streak_milestone", { days })) ? days : null;
  } catch (err) {
    console.error("postStreakMilestone failed", err);
    return null;
  }
}
