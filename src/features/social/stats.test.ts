import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db", async () => (await import("@/test/db")).createDbModule());

import { db } from "@/db";
import { activityEvents, attempts, reviewItems, reviewLogs, studySessions } from "@/db/schema";
import { createTestPattern, createTestProblem, createTestUser, resetDb } from "@/test/db";
import { getActiveDays, getBestSprints, getUserStats } from "./stats";

// Wednesday 2026-10-14 12:00 UTC; the week started Monday 2026-10-12.
const NOW = new Date("2026-10-14T12:00:00Z");
const at = (iso: string) => new Date(iso);

beforeEach(() => resetDb(db));

describe("getUserStats", () => {
  it("returns empty stats for users with no data and for an empty id list", async () => {
    const u = await createTestUser(db);
    const stats = await getUserStats([u.userId], NOW);
    expect(stats.get(u.userId)).toEqual({
      currentStreak: 0,
      longestStreak: 0,
      minutesThisWeek: 0,
      minutesAllTime: 0,
      solvedAllTime: { cpp: 0, python: 0, all: 0 },
      solvedThisWeek: { cpp: 0, python: 0, all: 0 },
    });
    expect((await getUserStats([], NOW)).size).toBe(0);
  });

  it("sums study minutes this week and all time", async () => {
    const u = await createTestUser(db);
    const other = await createTestUser(db);
    await db.insert(studySessions).values([
      { userId: u.userId, kind: "review", startedAt: at("2026-10-12T00:00:00Z"), minutes: 30 },
      { userId: u.userId, kind: "drill", startedAt: at("2026-10-14T09:00:00Z"), minutes: 15 },
      { userId: u.userId, kind: "drill", startedAt: at("2026-10-11T23:59:00Z"), minutes: 60 }, // last week (Sunday)
      { userId: other.userId, kind: "drill", startedAt: at("2026-10-13T10:00:00Z"), minutes: 999 },
    ]);
    const s = (await getUserStats([u.userId], NOW)).get(u.userId)!;
    expect(s.minutesThisWeek).toBe(45);
    expect(s.minutesAllTime).toBe(105);
  });

  it("counts distinct solved problems per language and overall", async () => {
    const u = await createTestUser(db);
    const [p1, p2, p3] = await Promise.all([createTestProblem(db), createTestProblem(db), createTestProblem(db)]);
    await db.insert(attempts).values([
      // p1 solved in both languages this week (+ a repeat) → counted once in `all`
      { userId: u.userId, problemId: p1.id, language: "cpp", outcome: "solved_clean", startedAt: at("2026-10-13T10:00:00Z") },
      { userId: u.userId, problemId: p1.id, language: "cpp", outcome: "solved_hints", startedAt: at("2026-10-13T11:00:00Z") },
      { userId: u.userId, problemId: p1.id, language: "python", outcome: "solved_hints", startedAt: at("2026-10-14T10:00:00Z") },
      // p2 solved last week in python
      { userId: u.userId, problemId: p2.id, language: "python", outcome: "solved_clean", startedAt: at("2026-10-05T10:00:00Z") },
      // p3 never solved
      { userId: u.userId, problemId: p3.id, language: "cpp", outcome: "failed", startedAt: at("2026-10-13T10:00:00Z") },
      { userId: u.userId, problemId: p3.id, language: "python", outcome: "read_solution", startedAt: at("2026-10-13T10:00:00Z") },
    ]);
    const s = (await getUserStats([u.userId], NOW)).get(u.userId)!;
    expect(s.solvedThisWeek).toEqual({ cpp: 1, python: 1, all: 1 });
    expect(s.solvedAllTime).toEqual({ cpp: 1, python: 2, all: 2 });
  });

  it("derives streaks from any kind of practice", async () => {
    const u = await createTestUser(db);
    const problem = await createTestProblem(db);
    const pattern = await createTestPattern(db);
    const [item] = await db
      .insert(reviewItems)
      .values({ userId: u.userId, itemType: "template", refId: pattern.id, language: "cpp" })
      .returning();
    // Past run: Oct 1–4 (4 days). Current run: Oct 12 (attempt), Oct 13 (review), Oct 14 (session).
    await db.insert(studySessions).values([
      { userId: u.userId, kind: "review", startedAt: at("2026-10-01T10:00:00Z"), minutes: 5 },
      { userId: u.userId, kind: "review", startedAt: at("2026-10-02T10:00:00Z"), minutes: 5 },
      { userId: u.userId, kind: "review", startedAt: at("2026-10-03T10:00:00Z"), minutes: 5 },
      { userId: u.userId, kind: "review", startedAt: at("2026-10-04T23:30:00Z"), minutes: 5 },
      { userId: u.userId, kind: "review", startedAt: at("2026-10-14T08:00:00Z"), minutes: 10 },
      // zero-minute sessions don't count as activity
      { userId: u.userId, kind: "review", startedAt: at("2026-10-08T08:00:00Z"), minutes: 0 },
    ]);
    await db.insert(attempts).values({
      userId: u.userId,
      problemId: problem.id,
      language: "cpp",
      outcome: "failed",
      startedAt: at("2026-10-12T10:00:00Z"),
    });
    await db.insert(reviewLogs).values({
      userId: u.userId,
      reviewItemId: item.id,
      rating: "good",
      reviewedAt: at("2026-10-13T10:00:00Z"),
    });

    const days = (await getActiveDays([u.userId], NOW)).get(u.userId)!;
    expect([...days].sort()).toEqual(["2026-10-01", "2026-10-02", "2026-10-03", "2026-10-04", "2026-10-12", "2026-10-13", "2026-10-14"]);

    const s = (await getUserStats([u.userId], NOW)).get(u.userId)!;
    expect(s.currentStreak).toBe(3);
    expect(s.longestStreak).toBe(4);
  });

  it("batches several users", async () => {
    const a = await createTestUser(db);
    const b = await createTestUser(db);
    await db.insert(studySessions).values([
      { userId: a.userId, kind: "review", startedAt: at("2026-10-13T10:00:00Z"), minutes: 20 },
      { userId: b.userId, kind: "review", startedAt: at("2026-10-14T10:00:00Z"), minutes: 40 },
    ]);
    const stats = await getUserStats([a.userId, b.userId], NOW);
    expect(stats.get(a.userId)!.minutesThisWeek).toBe(20);
    expect(stats.get(a.userId)!.currentStreak).toBe(1);
    expect(stats.get(b.userId)!.minutesThisWeek).toBe(40);
  });
});

describe("getBestSprints", () => {
  const sprint = (userId: string, name: string, problemsSolved: number, minutes: number, language: "cpp" | "python", createdAt: Date) => ({
    userId,
    type: "sprint_completed" as const,
    payload: { name, problemsSolved, minutes, language },
    createdAt,
  });

  it("picks the most problems, then fewer minutes, with since/language filters", async () => {
    const a = await createTestUser(db);
    const b = await createTestUser(db);
    await db.insert(activityEvents).values([
      sprint(a.userId, "Old big", 6, 60, "cpp", at("2026-09-01T10:00:00Z")),
      sprint(a.userId, "Slow five", 5, 50, "python", at("2026-10-13T10:00:00Z")),
      sprint(a.userId, "Fast five", 5, 30, "cpp", at("2026-10-13T11:00:00Z")),
      sprint(b.userId, "Only one", 2, 20, "python", at("2026-10-14T10:00:00Z")),
      { userId: b.userId, type: "drill_completed" as const, payload: { problemsSolved: 99 }, createdAt: at("2026-10-14T10:00:00Z") },
    ]);

    const all = await getBestSprints([a.userId, b.userId]);
    expect(all.get(a.userId)).toMatchObject({ name: "Old big", problemsSolved: 6, minutes: 60, language: "cpp" });
    expect(all.get(b.userId)).toMatchObject({ name: "Only one", problemsSolved: 2 });

    const week = await getBestSprints([a.userId, b.userId], { since: at("2026-10-12T00:00:00Z") });
    expect(week.get(a.userId)).toMatchObject({ name: "Fast five", problemsSolved: 5, minutes: 30 });

    const python = await getBestSprints([a.userId, b.userId], { language: "python" });
    expect(python.get(a.userId)).toMatchObject({ name: "Slow five", language: "python" });

    const cpp = await getBestSprints([b.userId], { language: "cpp" });
    expect(cpp.has(b.userId)).toBe(false);

    expect((await getBestSprints([])).size).toBe(0);
  });
});
