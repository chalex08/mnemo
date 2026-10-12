import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db", async () => (await import("@/test/db")).createDbModule());

import { db } from "@/db";
import { activityEvents, attempts, problemPatterns, reviewItems, studySessions } from "@/db/schema";
import { createTestPattern, createTestProblem, createTestUser, makeFriends, resetDb } from "@/test/db";
import { getLeaderboard } from "./queries";

// Wednesday 2026-10-14 12:00 UTC; week starts Monday 2026-10-12.
const NOW = new Date("2026-10-14T12:00:00Z");
const THIS_WEEK = new Date("2026-10-13T10:00:00Z");
const LAST_WEEK = new Date("2026-10-05T10:00:00Z");

beforeEach(() => resetDb(db));

async function setup() {
  const me = await createTestUser(db, { username: "me", displayName: "Me" });
  const ann = await createTestUser(db, { username: "ann", displayName: "Ann" });
  const bob = await createTestUser(db, { username: "bob", displayName: "Bob" });
  const pending = await createTestUser(db, { username: "pending", displayName: "Pending" });
  const declined = await createTestUser(db, { username: "declined", displayName: "Declined" });
  const stranger = await createTestUser(db, { username: "stranger", displayName: "Stranger" });
  await makeFriends(db, me.userId, ann.userId);
  await makeFriends(db, bob.userId, me.userId); // other direction
  await makeFriends(db, me.userId, pending.userId, "pending");
  await makeFriends(db, declined.userId, me.userId, "declined");
  await makeFriends(db, ann.userId, stranger.userId); // friend of a friend
  return { me, ann, bob, pending, declined, stranger };
}

describe("getLeaderboard", () => {
  it("includes only the viewer and accepted friends", async () => {
    const { me, ann, bob, stranger, pending } = await setup();
    await db.insert(studySessions).values([
      { userId: stranger.userId, kind: "drill", startedAt: THIS_WEEK, minutes: 500 },
      { userId: pending.userId, kind: "drill", startedAt: THIS_WEEK, minutes: 400 },
    ]);
    const rows = await getLeaderboard(me.userId, { metric: "hours" }, NOW);
    expect(rows.map((r) => r.username).sort()).toEqual(["ann", "bob", "me"]);
    expect(rows.filter((r) => r.isViewer).map((r) => r.userId)).toEqual([me.userId]);
    // Everyone is at 0: shared rank, alphabetical.
    expect(rows.map((r) => [r.displayName, r.rank, r.display])).toEqual([
      ["Ann", 1, "0 min"],
      ["Bob", 1, "0 min"],
      ["Me", 1, "0 min"],
    ]);
    expect(rows.find((r) => r.userId === ann.userId)).toMatchObject({ username: "ann", avatarUrl: null });
    expect(rows.some((r) => r.userId === bob.userId)).toBe(true);
  });

  it("returns only the viewer when they have no friends", async () => {
    const lonely = await createTestUser(db, { displayName: "Lonely" });
    const rows = await getLeaderboard(lonely.userId, { metric: "streak" }, NOW);
    expect(rows).toEqual([
      expect.objectContaining({ userId: lonely.userId, rank: 1, value: 0, display: "0 days", isViewer: true }),
    ]);
  });

  it("ranks study hours by period", async () => {
    const { me, ann, bob } = await setup();
    await db.insert(studySessions).values([
      { userId: me.userId, kind: "drill", startedAt: THIS_WEEK, minutes: 90 },
      { userId: ann.userId, kind: "drill", startedAt: THIS_WEEK, minutes: 90 },
      { userId: bob.userId, kind: "drill", startedAt: LAST_WEEK, minutes: 600 },
      { userId: bob.userId, kind: "drill", startedAt: THIS_WEEK, minutes: 30 },
    ]);
    const week = await getLeaderboard(me.userId, { metric: "hours", period: "week" }, NOW);
    expect(week.map((r) => [r.displayName, r.rank, r.display])).toEqual([
      ["Ann", 1, "1.5 h"],
      ["Me", 1, "1.5 h"],
      ["Bob", 3, "30 min"],
    ]);
    const all = await getLeaderboard(me.userId, { metric: "hours", period: "all" }, NOW);
    expect(all.map((r) => [r.displayName, r.rank, r.value])).toEqual([
      ["Bob", 1, 630],
      ["Ann", 2, 90],
      ["Me", 2, 90],
    ]);
  });

  it("ranks solved problems by period and language", async () => {
    const { me, ann } = await setup();
    const [p1, p2] = await Promise.all([createTestProblem(db), createTestProblem(db)]);
    await db.insert(attempts).values([
      { userId: me.userId, problemId: p1.id, language: "cpp", outcome: "solved_clean", startedAt: THIS_WEEK },
      { userId: me.userId, problemId: p1.id, language: "python", outcome: "solved_clean", startedAt: THIS_WEEK },
      { userId: ann.userId, problemId: p1.id, language: "python", outcome: "solved_hints", startedAt: LAST_WEEK },
      { userId: ann.userId, problemId: p2.id, language: "python", outcome: "solved_clean", startedAt: THIS_WEEK },
      { userId: ann.userId, problemId: p2.id, language: "cpp", outcome: "failed", startedAt: THIS_WEEK },
    ]);
    const value = (rows: Awaited<ReturnType<typeof getLeaderboard>>, id: string) => rows.find((r) => r.userId === id)!.value;

    const weekAll = await getLeaderboard(me.userId, { metric: "solved", period: "week", language: "all" }, NOW);
    expect([value(weekAll, me.userId), value(weekAll, ann.userId)]).toEqual([1, 1]);
    expect(weekAll.find((r) => r.userId === me.userId)!.display).toBe("1 solved");

    const allPython = await getLeaderboard(me.userId, { metric: "solved", period: "all", language: "python" }, NOW);
    expect(allPython[0]).toMatchObject({ userId: ann.userId, rank: 1, value: 2 });

    const weekCpp = await getLeaderboard(me.userId, { metric: "solved", period: "week", language: "cpp" }, NOW);
    expect(weekCpp[0]).toMatchObject({ userId: me.userId, value: 1 });
    expect(value(weekCpp, ann.userId)).toBe(0);
  });

  it("ranks current and longest streaks", async () => {
    const { me, ann } = await setup();
    const day = (d: string) => new Date(`${d}T10:00:00Z`);
    await db.insert(studySessions).values([
      // me: current 2 (13–14), longest 2
      { userId: me.userId, kind: "review", startedAt: day("2026-10-13"), minutes: 5 },
      { userId: me.userId, kind: "review", startedAt: day("2026-10-14"), minutes: 5 },
      // ann: current 1, longest 3
      ...["2026-10-01", "2026-10-02", "2026-10-03", "2026-10-14"].map((d) => ({
        userId: ann.userId,
        kind: "review" as const,
        startedAt: day(d),
        minutes: 5,
      })),
    ]);
    const current = await getLeaderboard(me.userId, { metric: "streak", period: "current" }, NOW);
    expect(current.slice(0, 2).map((r) => [r.displayName, r.value, r.display])).toEqual([
      ["Me", 2, "2 days"],
      ["Ann", 1, "1 day"],
    ]);
    const longest = await getLeaderboard(me.userId, { metric: "streak", period: "longest" }, NOW);
    expect(longest[0]).toMatchObject({ displayName: "Ann", value: 3 });
  });

  it("ranks patterns mastered by language view", async () => {
    const { me, ann } = await setup();
    const pattern = await createTestPattern(db);
    const problem = await createTestProblem(db);
    await db.insert(problemPatterns).values({ problemId: problem.id, patternId: pattern.id });
    await db.insert(reviewItems).values({
      userId: ann.userId,
      itemType: "template",
      refId: pattern.id,
      language: "python",
      state: 2, // mature: Review state, 30-day interval (shared definition in @/lib/mastery)
      stability: 30,
      scheduledDays: 30,
      reps: 4,
    });
    await db.insert(attempts).values({ userId: ann.userId, problemId: problem.id, language: "python", outcome: "solved_clean" });

    const combined = await getLeaderboard(me.userId, { metric: "patterns" }, NOW);
    expect(combined[0]).toMatchObject({ userId: ann.userId, value: 1, display: "1 pattern", rank: 1 });
    expect(combined.find((r) => r.userId === me.userId)).toMatchObject({ value: 0, rank: 2, display: "0 patterns" });

    const cpp = await getLeaderboard(me.userId, { metric: "patterns", language: "cpp" }, NOW);
    expect(cpp.every((r) => r.value === 0)).toBe(true);
  });

  it("ranks best sprints by accuracy, longer sprints breaking ties, 10+ items only", async () => {
    const { me, ann, bob } = await setup();
    const sprint = (userId: string, correct: number, total: number, minutes: number, createdAt: Date) => ({
      userId,
      type: "sprint_completed" as const,
      payload: { name: `Recognition sprint · ${correct}/${total}`, problemsSolved: correct, total, minutes, language: null, kind: "recognition" },
      createdAt,
    });
    await db.insert(activityEvents).values([
      sprint(me.userId, 8, 10, 4, THIS_WEEK),
      sprint(me.userId, 5, 5, 2, THIS_WEEK), // 100% but under 10 items: ignored
      sprint(ann.userId, 16, 20, 9, THIS_WEEK), // 80% like me, but longer
      sprint(bob.userId, 27, 30, 12, LAST_WEEK), // 90%
    ]);

    const all = await getLeaderboard(me.userId, { metric: "sprint" }, NOW);
    expect(all.map((r) => [r.displayName, r.rank, r.display, r.detail])).toEqual([
      ["Bob", 1, "27/30 (90%)", "30-item sprint · 12 min"],
      ["Ann", 2, "16/20 (80%)", "20-item sprint · 9 min"],
      ["Me", 3, "8/10 (80%)", "10-item sprint · 4 min"],
    ]);

    const week = await getLeaderboard(me.userId, { metric: "sprint", period: "week" }, NOW);
    expect(week.map((r) => r.displayName)).toEqual(["Ann", "Me", "Bob"]);
    expect(week[2]).toMatchObject({ display: "No sprint", rank: 3, scored: false });
    expect(week[0].scored).toBe(true);
    expect(week[2].detail).toBeUndefined();

    // Sprints are language-neutral: a language filter changes nothing.
    const python = await getLeaderboard(me.userId, { metric: "sprint", language: "python" }, NOW);
    expect(python.map((r) => r.displayName)).toEqual(["Bob", "Ann", "Me"]);
  });
});
