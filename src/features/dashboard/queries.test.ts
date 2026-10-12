import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db", async () => (await import("@/test/db")).createDbModule());

import { db } from "@/db";
import {
  attempts,
  flashcards,
  recognitionAttempts,
  recognitionItems,
  reviewItems,
  studySessions,
  templateDrills,
} from "@/db/schema";
import { recordReview } from "@/lib/srs";
import { createTestPattern, createTestProblem, createTestUser, resetDb } from "@/test/db";
import { getLanguageStats, getReviewForecast, getStreak, getStudyTime } from "./queries";

// Monday 2026-10-12 02:00 UTC = Monday 13:00 in Sydney (UTC+11, DST).
const NOW = new Date("2026-10-12T02:00:00Z");
const SYD = "Australia/Sydney";

beforeEach(async () => {
  await resetDb(db);
});

describe("getStudyTime", () => {
  it("buckets minutes by local Monday-start week", async () => {
    const user = await createTestUser(db);
    const other = await createTestUser(db);
    await db.insert(studySessions).values([
      // Sydney: Mon 2026-10-12 01:30 (this week). UTC: Sun 2026-10-11 (last week).
      { userId: user.userId, kind: "review", startedAt: new Date("2026-10-11T14:30:00Z"), minutes: 45 },
      // Wed 2026-10-07 in both zones.
      { userId: user.userId, kind: "drill", startedAt: new Date("2026-10-07T05:00:00Z"), minutes: 30 },
      { userId: user.userId, kind: "drill", startedAt: new Date("2026-10-07T06:00:00Z"), minutes: 51 },
      // Too old (13+ weeks ago).
      { userId: user.userId, kind: "mock", startedAt: new Date("2026-07-01T05:00:00Z"), minutes: 600 },
      // Someone else.
      { userId: other.userId, kind: "mock", startedAt: new Date("2026-10-12T01:00:00Z"), minutes: 600 },
    ]);

    const syd = await getStudyTime(user.userId, SYD, 7, { now: NOW });
    expect(syd.weeklyTarget).toBe(7);
    expect(syd.last12Weeks).toHaveLength(12);
    expect(syd.last12Weeks[11]).toEqual({ weekStart: "2026-10-12", hours: 0.8 });
    expect(syd.last12Weeks[10]).toEqual({ weekStart: "2026-10-05", hours: 1.4 });
    expect(syd.last12Weeks[0].weekStart).toBe("2026-07-27");
    expect(syd.hoursThisWeek).toBe(0.8);
    expect(syd.last12Weeks.slice(0, 10).every((w) => w.hours === 0)).toBe(true);

    const utc = await getStudyTime(user.userId, "UTC", 5, { now: NOW });
    expect(utc.hoursThisWeek).toBe(0);
    expect(utc.last12Weeks[10]).toEqual({ weekStart: "2026-10-05", hours: 2.1 });

    // Invalid zone falls back to UTC instead of throwing in Postgres.
    expect(await getStudyTime(user.userId, "Mars/Olympus", 5, { now: NOW })).toEqual(utc);
  });
});

describe("getStreak", () => {
  it("counts distinct local active days across all sources, per time zone", async () => {
    const user = await createTestUser(db);
    const other = await createTestUser(db);
    const pattern = await createTestPattern(db);
    const problem = await createTestProblem(db);
    const [ri] = await db.insert(recognitionItems).values({ summary: "s", answerPatternId: pattern.id }).returning();

    // review log: Sydney Oct 12 01:00 / UTC Oct 11
    await recordReview(user.userId, "template", pattern.id, "good", 0, "cpp", new Date("2026-10-11T14:00:00Z"));
    await db.insert(attempts).values({
      userId: user.userId,
      problemId: problem.id,
      language: "cpp",
      outcome: "failed",
      startedAt: new Date("2026-10-10T20:00:00Z"), // Sydney Oct 11 / UTC Oct 10
    });
    await db.insert(studySessions).values([
      { userId: user.userId, kind: "review", startedAt: new Date("2026-10-09T15:00:00Z"), minutes: 10 }, // Syd 10 / UTC 9
      { userId: user.userId, kind: "review", startedAt: new Date("2026-10-06T12:00:00Z"), minutes: 0 }, // ignored
    ]);
    await db.insert(templateDrills).values({
      userId: user.userId,
      patternId: pattern.id,
      language: "python",
      rating: "perfect",
      createdAt: new Date("2026-10-08T23:00:00Z"), // Syd 9 / UTC 8
    });
    await db.insert(recognitionAttempts).values({
      userId: user.userId,
      itemId: ri.id,
      correct: true,
      createdAt: new Date("2026-10-12T01:00:00Z"), // Oct 12 in both
    });
    // An older isolated run of 2 days, and someone else's activity that would bridge gaps.
    await db.insert(studySessions).values([
      { userId: user.userId, kind: "drill", startedAt: new Date("2026-09-01T03:00:00Z"), minutes: 5 },
      { userId: user.userId, kind: "drill", startedAt: new Date("2026-09-02T03:00:00Z"), minutes: 5 },
      { userId: other.userId, kind: "drill", startedAt: new Date("2026-10-07T03:00:00Z"), minutes: 5 },
    ]);

    // Sydney: Oct 9, 10, 11, 12 (two sources on the 12th).
    expect(await getStreak(user.userId, SYD, { now: NOW })).toEqual({ current: 4, longest: 4, activeToday: true });
    // UTC: Oct 8, 9, 10, 11, 12.
    expect(await getStreak(user.userId, "UTC", { now: NOW })).toEqual({ current: 5, longest: 5, activeToday: true });
    // Los Angeles (UTC-7): today is Oct 11; days Oct 8, 9, 10, 11 -> 4, plus 11 from recognition.
    expect(await getStreak(user.userId, "America/Los_Angeles", { now: NOW })).toEqual({
      current: 4,
      longest: 4,
      activeToday: true,
    });
    // A day later in UTC without activity today: streak continues from yesterday.
    expect(await getStreak(user.userId, "UTC", { now: new Date("2026-10-13T12:00:00Z") })).toEqual({
      current: 5,
      longest: 5,
      activeToday: false,
    });
    expect(await getStreak(other.userId, "UTC", { now: NOW })).toEqual({ current: 0, longest: 1, activeToday: false });
  });

  it("returns zeros for a user with no activity", async () => {
    const user = await createTestUser(db);
    expect(await getStreak(user.userId, SYD, { now: NOW })).toEqual({ current: 0, longest: 0, activeToday: false });
  });
});

describe("getReviewForecast", () => {
  it("counts visible items per local due day with language filtering", async () => {
    const user = await createTestUser(db);
    const other = await createTestUser(db);
    const pattern = await createTestPattern(db);
    const problem = await createTestProblem(db);
    const [ri] = await db.insert(recognitionItems).values({ summary: "s", answerPatternId: pattern.id }).returning();
    const [neutral, syntaxPy, privateOther, privateMine] = await db
      .insert(flashcards)
      .values([
        { deck: "trigger", front: "f", back: "b" },
        { deck: "syntax", language: "python", front: "f", back: "b" },
        { deck: "trigger", front: "theirs", back: "b", createdBy: other.userId },
        { deck: "trigger", front: "mine", back: "b", createdBy: user.userId },
      ])
      .returning();
    const u = user.userId;
    const d = (iso: string) => new Date(iso);
    await db.insert(reviewItems).values([
      { userId: u, itemType: "template", refId: pattern.id, language: "cpp", due: d("2026-10-01T00:00:00Z") }, // overdue
      { userId: u, itemType: "template", refId: pattern.id, language: "python", due: d("2026-10-13T09:00:00Z") },
      { userId: u, itemType: "problem", refId: problem.id, language: "cpp", due: d("2026-10-14T09:00:00Z") },
      { userId: u, itemType: "problem", refId: problem.id, language: "python", due: d("2026-10-26T00:00:00Z") }, // past window
      { userId: u, itemType: "recognition", refId: ri.id, due: d("2026-10-12T10:00:00Z") },
      { userId: u, itemType: "flashcard", refId: neutral.id, due: d("2026-10-15T09:00:00Z") },
      { userId: u, itemType: "flashcard", refId: syntaxPy.id, due: d("2026-10-15T09:00:00Z") },
      { userId: u, itemType: "flashcard", refId: privateOther.id, due: d("2026-10-15T09:00:00Z") }, // hidden
      { userId: u, itemType: "flashcard", refId: privateMine.id, due: d("2026-10-16T09:00:00Z") },
      { userId: u, itemType: "flashcard", refId: crypto.randomUUID(), due: d("2026-10-16T09:00:00Z") }, // deleted card
      { userId: other.userId, itemType: "recognition", refId: ri.id, due: d("2026-10-12T00:00:00Z") },
    ]);

    const counts = (f: { count: number }[]) => f.map((x) => x.count);
    const all = await getReviewForecast(u, "UTC", undefined, { now: NOW });
    expect(all).toHaveLength(14);
    expect(all[0].date).toBe("2026-10-12");
    expect(all[13].date).toBe("2026-10-25");
    expect(counts(all)).toEqual([2, 1, 1, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0]);

    const cpp = await getReviewForecast(u, "UTC", "cpp", { now: NOW });
    expect(counts(cpp).slice(0, 5)).toEqual([2, 0, 1, 1, 1]);
    const py = await getReviewForecast(u, "UTC", "python", { now: NOW });
    expect(counts(py).slice(0, 5)).toEqual([1, 1, 0, 2, 1]);

    // Sydney: 2026-10-12T10:00Z is Oct 12 21:00 local; 2026-10-15T09:00Z is Oct 15 20:00 local.
    // Today in Sydney is Oct 12; the python problem due 2026-10-26T00:00Z = Oct 26 11:00 local, still outside.
    const syd = await getReviewForecast(u, SYD, undefined, { now: NOW });
    expect(syd[0].date).toBe("2026-10-12");
    expect(counts(syd)).toEqual([2, 1, 1, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    // Later in the day in Sydney (Oct 13 local) the Oct 12 items fold into "today".
    const sydLater = await getReviewForecast(u, SYD, undefined, { now: new Date("2026-10-12T14:00:00Z") });
    expect(sydLater[0]).toEqual({ date: "2026-10-13", count: 3 });
  });
});

describe("getLanguageStats", () => {
  it("returns every language with solved counts, averages and mastered templates", async () => {
    const user = await createTestUser(db);
    const other = await createTestUser(db);
    const [p1, p2, p3] = [await createTestPattern(db), await createTestPattern(db), await createTestPattern(db)];
    const [x, y] = [await createTestProblem(db), await createTestProblem(db)];
    const u = user.userId;
    await db.insert(attempts).values([
      { userId: u, problemId: x.id, language: "cpp", outcome: "solved_clean", durationSeconds: 100 },
      { userId: u, problemId: x.id, language: "cpp", outcome: "solved_hints", durationSeconds: 201 },
      { userId: u, problemId: y.id, language: "cpp", outcome: "failed", durationSeconds: 50 },
      { userId: u, problemId: y.id, language: "python", outcome: "read_solution", durationSeconds: 50 },
      { userId: other.userId, problemId: y.id, language: "python", outcome: "solved_clean", durationSeconds: 10 },
    ]);
    await db.insert(reviewItems).values([
      { userId: u, itemType: "template", refId: p1.id, language: "cpp", state: 2, stability: 30, scheduledDays: 30 },
      { userId: u, itemType: "template", refId: p2.id, language: "cpp", state: 2, stability: 21, scheduledDays: 21 },
      { userId: u, itemType: "template", refId: p3.id, language: "cpp", state: 2, stability: 40, scheduledDays: 20 },
      { userId: u, itemType: "template", refId: p1.id, language: "python", state: 3, stability: 40, scheduledDays: 40 },
      { userId: other.userId, itemType: "template", refId: p2.id, language: "python", state: 2, stability: 40, scheduledDays: 40 },
    ]);
    expect(await getLanguageStats(u)).toEqual([
      { language: "cpp", problemsSolved: 1, templatesMastered: 2, avgSolveSeconds: 151 },
      { language: "python", problemsSolved: 0, templatesMastered: 0, avgSolveSeconds: null },
      { language: "python2", problemsSolved: 0, templatesMastered: 0, avgSolveSeconds: null },
    ]);
    expect(await getLanguageStats(other.userId)).toEqual([
      { language: "cpp", problemsSolved: 0, templatesMastered: 0, avgSolveSeconds: null },
      { language: "python", problemsSolved: 1, templatesMastered: 1, avgSolveSeconds: 10 },
      { language: "python2", problemsSolved: 0, templatesMastered: 0, avgSolveSeconds: null },
    ]);
  });
});
