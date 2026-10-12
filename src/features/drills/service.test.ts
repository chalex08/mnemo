import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/db", async () => (await import("@/test/db")).createDbModule());

import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { activityEvents, attempts, problemPatterns, reviewLogs, templateDrills } from "@/db/schema";
import { createTestPattern, createTestProblem, createTestUser, resetDb } from "@/test/db";
import { getReviewItem } from "@/lib/srs";
import { saveDrill, safeTimeZone } from "./service";

beforeEach(() => resetDb(db));

async function events(userId: string, type: "drill_completed" | "template_mastered" | "pattern_mastered") {
  return db
    .select()
    .from(activityEvents)
    .where(and(eq(activityEvents.userId, userId), eq(activityEvents.type, type)));
}

/** Drills perfectly at each due date until the card is mature; returns the last result's time. */
async function drillUntilMastered(userId: string, patternId: string, language: "cpp" | "python", start: Date) {
  let now = start;
  for (let i = 0; i < 20; i++) {
    const res = await saveDrill(userId, { patternId, language, code: "x", rating: "perfect", durationSeconds: 60 }, now);
    if (res.mastery === "mastered") return { res, now };
    now = new Date(new Date(res.due).getTime() + 60_000);
  }
  throw new Error("never mastered");
}

describe("saveDrill", () => {
  it("stores the drill, records an FSRS review in that language and posts drill_completed for perfect", async () => {
    const user = await createTestUser(db);
    const pattern = await createTestPattern(db);
    const res = await saveDrill(user.userId, {
      patternId: pattern.id,
      language: "python",
      code: "def f(): pass",
      rating: "perfect",
      durationSeconds: 95.4,
    });

    const [drill] = await db.select().from(templateDrills).where(eq(templateDrills.id, res.drillId));
    expect(drill).toMatchObject({ userId: user.userId, language: "python", rating: "perfect", durationSeconds: 95 });

    const item = await getReviewItem(user.userId, "template", pattern.id, "python");
    expect(item?.reps).toBe(1);
    expect(await getReviewItem(user.userId, "template", pattern.id, "cpp")).toBeNull();
    const [log] = await db.select().from(reviewLogs).where(eq(reviewLogs.reviewItemId, item!.id));
    expect(log).toMatchObject({ rating: "good", durationMs: 95_000 });

    const posted = await events(user.userId, "drill_completed");
    expect(posted).toHaveLength(1);
    expect(posted[0].payload).toMatchObject({
      drillId: res.drillId,
      patternId: pattern.id,
      slug: pattern.slug,
      language: "python",
      rating: "perfect",
      durationSeconds: 95,
    });
    expect(res.posted.drillCompleted).toBe(true);
  });

  it("maps ratings to FSRS and only posts drill_completed for perfect", async () => {
    const user = await createTestUser(db);
    const pattern = await createTestPattern(db);
    await saveDrill(user.userId, { patternId: pattern.id, language: "cpp", code: "", rating: "forgot", durationSeconds: 10 });
    await saveDrill(user.userId, { patternId: pattern.id, language: "cpp", code: "", rating: "minor_slip", durationSeconds: 10 });
    const ratings = (await db.select({ rating: reviewLogs.rating }).from(reviewLogs)).map((r) => r.rating).sort();
    expect(ratings).toEqual(["again", "hard"]);
    expect(await events(user.userId, "drill_completed")).toHaveLength(0);
  });

  it("posts at most one drill_completed per pattern and language per day", async () => {
    const user = await createTestUser(db);
    const pattern = await createTestPattern(db);
    const input = { patternId: pattern.id, code: "", rating: "perfect" as const, durationSeconds: 30 };
    const a = await saveDrill(user.userId, { ...input, language: "cpp" });
    const b = await saveDrill(user.userId, { ...input, language: "cpp" });
    const c = await saveDrill(user.userId, { ...input, language: "python" });
    expect([a.posted.drillCompleted, b.posted.drillCompleted, c.posted.drillCompleted]).toEqual([true, false, true]);
    expect(await events(user.userId, "drill_completed")).toHaveLength(2);
    expect(await db.select().from(templateDrills)).toHaveLength(3);
  });

  it("posts template_mastered once per language, and pattern_mastered once the pattern score reaches 80", async () => {
    const user = await createTestUser(db);
    const pattern = await createTestPattern(db);
    const { res, now } = await drillUntilMastered(user.userId, pattern.id, "cpp", new Date());
    expect(res.posted.templateMastered).toBe(true);
    expect(res.posted.patternMastered).toBe(false);

    // Further perfect drills don't repost it.
    const again = await saveDrill(
      user.userId,
      { patternId: pattern.id, language: "cpp", code: "", rating: "perfect", durationSeconds: 1 },
      new Date(new Date(res.due).getTime() + 60_000),
    );
    expect(again.posted.templateMastered).toBe(false);
    expect(await events(user.userId, "template_mastered")).toHaveLength(1);

    const py = await drillUntilMastered(user.userId, pattern.id, "python", now);
    expect(py.res.posted.templateMastered).toBe(true);
    // Mature templates alone score 40: not a mastered pattern yet.
    expect(py.res.posted.patternMastered).toBe(false);
    expect(await events(user.userId, "template_mastered")).toHaveLength(2);

    // A clean solve of the pattern's only linked problem brings C++ to 80; the next drill posts it.
    const problem = await createTestProblem(db);
    await db.insert(problemPatterns).values({ problemId: problem.id, patternId: pattern.id });
    await db.insert(attempts).values({ userId: user.userId, problemId: problem.id, language: "cpp", outcome: "solved_clean" });
    const later = new Date(new Date(py.res.due).getTime() + 60_000);
    const drill = () =>
      saveDrill(user.userId, { patternId: pattern.id, language: "cpp", code: "", rating: "perfect", durationSeconds: 1 }, later);
    expect((await drill()).posted.patternMastered).toBe(true);
    expect((await drill()).posted.patternMastered).toBe(false);
    const pm = await events(user.userId, "pattern_mastered");
    expect(pm).toHaveLength(1);
    expect(pm[0].payload).toEqual({ patternId: pattern.id, slug: pattern.slug, name: pattern.name });
  });

  it("rejects unknown patterns and clamps durations", async () => {
    const user = await createTestUser(db);
    await expect(
      saveDrill(user.userId, {
        patternId: crypto.randomUUID(),
        language: "cpp",
        code: "",
        rating: "perfect",
        durationSeconds: 1,
      }),
    ).rejects.toThrow(/not found/);

    const pattern = await createTestPattern(db);
    const res = await saveDrill(user.userId, {
      patternId: pattern.id,
      language: "cpp",
      code: "",
      rating: "forgot",
      durationSeconds: 999_999,
    });
    const [drill] = await db.select().from(templateDrills).where(eq(templateDrills.id, res.drillId));
    expect(drill.durationSeconds).toBe(4 * 60 * 60);
  });
});

describe("safeTimeZone", () => {
  it("accepts IANA zones and falls back to UTC", () => {
    expect(safeTimeZone("Australia/Sydney")).toBe("Australia/Sydney");
    expect(safeTimeZone("Not/AZone")).toBe("UTC");
    expect(safeTimeZone(undefined)).toBe("UTC");
  });
});
