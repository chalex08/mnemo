import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db", async () => (await import("@/test/db")).createDbModule());

import { db } from "@/db";
import { activityEvents, recognitionAttempts, recognitionItems } from "@/db/schema";
import { createTestPattern, createTestUser, makeFriends, resetDb } from "@/test/db";
import { getSprintPatternOptions, getWeakestPatterns, pickSprintItems, pickWeakestPatternIds } from "./queries";
import { getConfusionPairs, getFriendsBestSprints, getSprintStats } from "./stats";

beforeEach(async () => {
  await resetDb(db);
});

async function createItem(patternId: string, complexity = "O(n) time, O(1) space") {
  const [row] = await db
    .insert(recognitionItems)
    .values({ summary: `item ${crypto.randomUUID()}`, answerPatternId: patternId, answerComplexity: complexity })
    .returning();
  return row;
}

async function attempt(userId: string, itemId: string, chosenPatternId: string | null, correct: boolean, responseMs = 1000) {
  await db.insert(recognitionAttempts).values({ userId, itemId, chosenPatternId, correct, responseMs });
}

async function sprintEvent(userId: string, correct: number, total: number, createdAt: Date, kind: string | null = "recognition") {
  await db.insert(activityEvents).values({
    userId,
    type: "sprint_completed",
    payload: {
      name: `Recognition sprint · ${correct}/${total}`,
      problemsSolved: correct,
      minutes: 3,
      language: "cpp",
      ...(kind ? { kind, total, avgResponseMs: 1000, firstAttemptId: crypto.randomUUID() } : {}),
    },
    createdAt,
  });
}

describe("getConfusionPairs", () => {
  it("counts only wrong, non-null picks for the user, most common first", async () => {
    const me = await createTestUser(db);
    const other = await createTestUser(db);
    const a = await createTestPattern(db, "a-two-pointers");
    const b = await createTestPattern(db, "b-sliding-window");
    const c = await createTestPattern(db, "c-binary-search");
    const itemA = await createItem(a.id);
    const itemB = await createItem(b.id);

    await attempt(me.userId, itemA.id, b.id, false); // a → b
    await attempt(me.userId, itemA.id, b.id, false); // a → b
    await attempt(me.userId, itemA.id, c.id, false); // a → c
    await attempt(me.userId, itemB.id, a.id, false); // b → a
    await attempt(me.userId, itemB.id, a.id, false); // b → a
    await attempt(me.userId, itemB.id, a.id, false); // b → a
    await attempt(me.userId, itemA.id, a.id, true); // correct: ignored
    await attempt(me.userId, itemA.id, null, false); // timeout: ignored
    await attempt(other.userId, itemA.id, c.id, false); // other user: ignored

    const pairs = await getConfusionPairs(me.userId);
    expect(pairs.map((p) => [p.actualSlug, p.chosenSlug, p.count])).toEqual([
      ["b-sliding-window", "a-two-pointers", 3],
      ["a-two-pointers", "b-sliding-window", 2],
      ["a-two-pointers", "c-binary-search", 1],
    ]);
    expect(pairs[0]).toMatchObject({ actualPatternId: b.id, chosenPatternId: a.id, actualPatternName: b.name });
    expect(await getConfusionPairs(me.userId, { limit: 1 })).toHaveLength(1);
    expect(await getConfusionPairs((await createTestUser(db)).userId)).toEqual([]);
  });
});

describe("getSprintStats", () => {
  it("returns empty stats for a new user", async () => {
    const me = await createTestUser(db);
    expect(await getSprintStats(me.userId)).toEqual({
      sprintsCompleted: 0,
      bestScore: null,
      lastScore: null,
      totalAttempts: 0,
      accuracy: null,
      avgResponseMs: null,
      byPattern: [],
      recent: [],
    });
  });

  it("aggregates sprint events and attempts", async () => {
    const me = await createTestUser(db);
    const other = await createTestUser(db);
    const a = await createTestPattern(db, "a");
    const b = await createTestPattern(db, "b");
    const itemA = await createItem(a.id);
    const itemB = await createItem(b.id);
    await attempt(me.userId, itemA.id, a.id, true, 1000);
    await attempt(me.userId, itemA.id, a.id, true, 2000);
    await attempt(me.userId, itemB.id, a.id, false, 3000);
    await attempt(me.userId, itemB.id, b.id, true, 6000);
    await attempt(other.userId, itemB.id, b.id, true, 9000);

    await sprintEvent(me.userId, 7, 10, new Date("2026-01-01T00:00:00Z"));
    await sprintEvent(me.userId, 9, 10, new Date("2026-01-02T00:00:00Z"));
    await sprintEvent(me.userId, 18, 20, new Date("2026-01-02T12:00:00Z")); // 90% too, but longer → best
    await sprintEvent(me.userId, 2, 2, new Date("2026-01-03T00:00:00Z")); // 100%, but under 10 items: unranked
    await sprintEvent(me.userId, 1, 4, new Date("2026-01-04T00:00:00Z")); // last
    await sprintEvent(me.userId, 5, 5, new Date("2026-01-05T00:00:00Z"), null); // not a recognition sprint
    await sprintEvent(other.userId, 10, 10, new Date("2026-01-05T00:00:00Z"));

    const stats = await getSprintStats(me.userId);
    expect(stats.sprintsCompleted).toBe(5);
    expect(stats.bestScore).toEqual({ correct: 18, total: 20, pct: 90 });
    expect(stats.lastScore).toEqual({ correct: 1, total: 4, pct: 25 });
    expect(stats.recent.map((r) => r.pct)).toEqual([25, 100, 90, 90, 70]);
    expect(stats.totalAttempts).toBe(4);
    expect(stats.accuracy).toBe(0.75);
    expect(stats.avgResponseMs).toBe(3000);
    expect(stats.byPattern).toEqual([
      { patternId: b.id, name: "b", slug: "b", attempts: 2, correct: 1, accuracy: 0.5 },
      { patternId: a.id, name: "a", slug: "a", attempts: 2, correct: 2, accuracy: 1 },
    ]);
  });
});

describe("getFriendsBestSprints", () => {
  it("includes me and accepted friends only, each with their best ranked sprint", async () => {
    const me = await createTestUser(db);
    const friend = await createTestUser(db);
    const reverseFriend = await createTestUser(db);
    const pending = await createTestUser(db);
    const stranger = await createTestUser(db);
    const noSprints = await createTestUser(db);
    await makeFriends(db, me.userId, friend.userId);
    await makeFriends(db, reverseFriend.userId, me.userId);
    await makeFriends(db, me.userId, pending.userId, "pending");
    await makeFriends(db, me.userId, noSprints.userId);

    const t = (d: number) => new Date(Date.UTC(2026, 0, d));
    await sprintEvent(me.userId, 5, 10, t(1));
    await sprintEvent(me.userId, 8, 10, t(2));
    await sprintEvent(friend.userId, 9, 10, t(3));
    await sprintEvent(friend.userId, 3, 10, t(4));
    await sprintEvent(reverseFriend.userId, 4, 4, t(5)); // under 10 items: never ranked
    await sprintEvent(reverseFriend.userId, 10, 20, t(6));
    await sprintEvent(noSprints.userId, 3, 3, t(6)); // only a short sprint → omitted
    await sprintEvent(pending.userId, 10, 10, t(6));
    await sprintEvent(stranger.userId, 10, 10, t(7));

    const best = await getFriendsBestSprints(me.userId);
    expect(best.map((b) => [b.username, b.correct, b.total, b.pct, b.isMe])).toEqual([
      [friend.username, 9, 10, 90, false],
      [me.username, 8, 10, 80, true],
      [reverseFriend.username, 10, 20, 50, false],
    ]);
    expect(best[0].achievedAt).toEqual(t(3));
  });

  it("breaks accuracy ties with the longer sprint, then the earlier one", async () => {
    const me = await createTestUser(db);
    const a = await createTestUser(db);
    const b = await createTestUser(db);
    await makeFriends(db, me.userId, a.userId);
    await makeFriends(db, me.userId, b.userId);
    const t = (d: number) => new Date(Date.UTC(2026, 0, d));
    await sprintEvent(me.userId, 8, 10, t(1));
    await sprintEvent(a.userId, 24, 30, t(2)); // 80%, longest
    await sprintEvent(b.userId, 8, 10, t(3)); // 80%, same length as me but later
    const best = await getFriendsBestSprints(me.userId);
    expect(best.map((r) => r.userId)).toEqual([a.userId, me.userId, b.userId]);
  });
});

describe("weakest patterns / item picking", () => {
  it("ranks by accuracy, then untried patterns by least practised", async () => {
    const me = await createTestUser(db);
    const strong = await createTestPattern(db, "strong");
    const weak = await createTestPattern(db, "weak");
    const untried = await createTestPattern(db, "untried");
    await createTestPattern(db, "no-items");
    const s = await createItem(strong.id);
    const w = await createItem(weak.id);
    await createItem(untried.id);
    await createItem(untried.id);
    await attempt(me.userId, s.id, strong.id, true);
    await attempt(me.userId, w.id, strong.id, false);
    await attempt(me.userId, w.id, weak.id, true);

    const options = await getSprintPatternOptions();
    expect(Object.fromEntries(options.map((o) => [o.slug, o.itemCount]))).toEqual({
      strong: 1,
      weak: 1,
      untried: 2,
      "no-items": 0,
    });

    const ranked = await getWeakestPatterns(me.userId);
    expect(ranked.map((r) => r.patternId)).toEqual([weak.id, strong.id, untried.id]);
    expect(ranked[2]).toMatchObject({ attempts: 0, itemCount: 2 });

    expect(pickWeakestPatternIds([{ patternId: "x", itemCount: 1 }], 10)).toEqual(["x"]);
    expect(
      pickWeakestPatternIds(
        ["p1", "p2", "p3", "p4", "p5"].map((patternId) => ({ patternId, itemCount: 4 })),
        10,
      ),
    ).toEqual(["p1", "p2", "p3"]);

    const weakest = await pickSprintItems(me.userId, { scope: "weakest", length: 10 });
    expect(weakest).toHaveLength(4);
    const only = await pickSprintItems(me.userId, { scope: "patterns", patternIds: [untried.id], length: 10 });
    expect(only).toHaveLength(2);
    expect(Object.keys(only[0]).sort()).toEqual(["id", "summary"]);
    expect(await pickSprintItems(me.userId, { scope: "all", length: 3 })).toHaveLength(3);
    expect(await pickSprintItems(me.userId, { scope: "patterns", patternIds: [], length: 10 })).toEqual([]);
  });
});
