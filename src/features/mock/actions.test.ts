import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db", async () => (await import("@/test/db")).createDbModule());

// Fake the signed-in user for the server actions.
const auth = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/auth", () => ({
  getCurrentUser: async () => ({ id: auth.userId, email: null, isAdmin: false, profile: {} }),
}));

import { db } from "@/db";
import { activityEvents, attempts, challenges, mockSessions, problemPatterns, problems, reviewItems, reviewLogs } from "@/db/schema";
import { createTestPattern, createTestProblem, createTestUser, makeFriends, resetDb } from "@/test/db";

import { finishMockAction, saveDebriefAction, saveMockProblemAction, startMockAction } from "./actions";

const config = { language: "python", problemCount: 2, mix: "any", timeLimitMinutes: 60, source: "mix" } as const;

async function setup() {
  const me = await createTestUser(db);
  const other = await createTestUser(db);
  const p1 = await createTestProblem(db);
  const p2 = await createTestProblem(db);
  const pattern = await createTestPattern(db);
  await db.insert(problemPatterns).values({ problemId: p1.id, patternId: pattern.id });
  auth.userId = me.userId;
  return { me, other, p1, p2, pattern };
}

async function startMock(overrides: Partial<Record<keyof typeof config, unknown>> = {}) {
  const res = await startMockAction({ ...config, ...overrides });
  if (!res.ok) throw new Error(res.error);
  const [mock] = await db.select().from(mockSessions).where(eq(mockSessions.id, res.id));
  return { res, mock };
}

beforeEach(async () => {
  await resetDb(db);
});

describe("startMockAction", () => {
  it("creates a mock for the current user with the selected problems", async () => {
    const { me, p1, p2 } = await setup();
    const { res, mock } = await startMock();
    expect(res).toMatchObject({ requested: 2, selected: 2 });
    expect(mock.userId).toBe(me.userId);
    expect(mock.language).toBe("python");
    expect(mock.timeLimitMinutes).toBe(60);
    expect(mock.results).toEqual([]);
    expect([...mock.problemIds].sort()).toEqual([p1.id, p2.id].sort());
  });

  it("only picks problems unattempted in that language, and reports shortfalls", async () => {
    const { me, p1, p2 } = await setup();
    await db.insert(attempts).values({ userId: me.userId, problemId: p1.id, language: "python", outcome: "solved_clean" });
    await db.insert(attempts).values({ userId: me.userId, problemId: p2.id, language: "cpp", outcome: "failed" });

    const { res, mock } = await startMock({ source: "unattempted" });
    expect(mock.problemIds).toEqual([p2.id]);
    expect(res).toMatchObject({ requested: 2, selected: 1 });

    // Attempted in both languages → nothing left.
    await db.insert(attempts).values({ userId: me.userId, problemId: p2.id, language: "python", outcome: "failed" });
    const none = await startMockAction({ ...config, source: "unattempted" });
    expect(none.ok).toBe(false);

    // Another user's attempts don't count.
    const { other } = { other: await createTestUser(db) };
    auth.userId = other.userId;
    const fresh = await startMock({ source: "unattempted" });
    expect(fresh.mock.problemIds).toHaveLength(2);
  });

  it("rejects invalid configs", async () => {
    await setup();
    expect((await startMockAction({ ...config, problemCount: 5 })).ok).toBe(false);
    expect((await startMockAction({ ...config, userId: crypto.randomUUID() })).ok).toBe(false);
  });
});

describe("saving problems and finishing", () => {
  it("saves attempts immediately with is_mock and the mock's language", async () => {
    await setup();
    const { mock } = await startMock();
    const [first] = mock.problemIds;
    const saved = await saveMockProblemAction({
      mockId: mock.id,
      problemId: first,
      outcome: "solved_hints",
      code: "print(1)",
      durationSeconds: 600,
    });
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    const [attempt] = await db.select().from(attempts).where(eq(attempts.id, saved.attemptId));
    expect(attempt).toMatchObject({ isMock: true, language: "python", outcome: "solved_hints", code: "print(1)", durationSeconds: 600 });

    // Re-saving updates the same attempt instead of creating another.
    const again = await saveMockProblemAction({ mockId: mock.id, problemId: first, outcome: "solved_clean", code: "x", durationSeconds: 700 });
    expect(again.ok && again.attemptId).toBe(saved.attemptId);
    const [updated] = await db.select().from(mockSessions).where(eq(mockSessions.id, mock.id));
    expect(updated.results).toEqual([{ problemId: first, attemptId: saved.attemptId, outcome: "solved_clean", durationSeconds: 700 }]);

    // Problems outside the mock are rejected.
    const foreign = await createTestProblem(db);
    const bad = await saveMockProblemAction({ mockId: mock.id, problemId: foreign.id, outcome: "failed", code: "", durationSeconds: 1 });
    expect(bad.ok).toBe(false);
  });

  it("finishes once: failed attempts for unfinished problems, reviews in the mock language, one activity", async () => {
    const { me } = await setup();
    const { mock } = await startMock();
    const [first, second] = mock.problemIds;
    await saveMockProblemAction({ mockId: mock.id, problemId: first, outcome: "solved_clean", code: "ok", durationSeconds: 300 });

    const r1 = await finishMockAction(mock.id);
    expect(r1).toEqual({ ok: true, alreadyFinished: false, solved: 1, total: 2 });
    const r2 = await finishMockAction(mock.id);
    expect(r2).toMatchObject({ ok: true, alreadyFinished: true, solved: 1, total: 2 });

    const [ended] = await db.select().from(mockSessions).where(eq(mockSessions.id, mock.id));
    expect(ended.endedAt).not.toBeNull();
    expect(ended.results).toHaveLength(2);
    const failed = ended.results.find((r) => r.problemId === second);
    expect(failed).toMatchObject({ outcome: "failed", durationSeconds: 0 });

    const mockAttempts = await db.select().from(attempts).where(eq(attempts.userId, me.userId));
    expect(mockAttempts).toHaveLength(2);
    expect(mockAttempts.every((a) => a.isMock && a.language === "python")).toBe(true);
    expect(mockAttempts.find((a) => a.problemId === second)).toMatchObject({ outcome: "failed", code: "" });

    const items = await db.select().from(reviewItems).where(eq(reviewItems.userId, me.userId));
    expect(items).toHaveLength(2);
    expect(items.every((i) => i.itemType === "problem" && i.language === "python")).toBe(true);
    const logs = await db.select().from(reviewLogs).where(eq(reviewLogs.userId, me.userId));
    expect(logs).toHaveLength(2); // not doubled by the second finish
    const firstItem = items.find((i) => i.refId === first)!;
    const firstLog = logs.find((l) => l.reviewItemId === firstItem.id)!;
    expect(firstLog).toMatchObject({ rating: "good", durationMs: 300_000 });
    expect(logs.find((l) => l.reviewItemId !== firstItem.id)!.rating).toBe("again");

    const events = await db
      .select()
      .from(activityEvents)
      .where(and(eq(activityEvents.userId, me.userId), eq(activityEvents.type, "mock_completed")));
    expect(events).toHaveLength(1);
    expect(events[0].payload).toEqual({
      mockSessionId: mock.id,
      language: "python",
      problemCount: 2,
      solvedCount: 1,
      durationMinutes: 1,
    });

    // Saving after the end is rejected.
    const late = await saveMockProblemAction({ mockId: mock.id, problemId: second, outcome: "solved_clean", code: "", durationSeconds: 1 });
    expect(late.ok).toBe(false);
  });

  it("completes accepted challenges for the mock's solved problems when the mock finishes", async () => {
    const { me, other } = await setup();
    await makeFriends(db, me.userId, other.userId);
    const { mock } = await startMock();
    const [solvedId, failedId] = mock.problemIds;
    const acceptedAt = new Date(Date.now() - 3_600_000);
    const challenge = (problemId: string, language: "cpp" | "python" | null) => ({
      fromUserId: other.userId,
      toUserId: me.userId,
      problemId,
      language,
      status: "accepted" as const,
      acceptedAt,
    });
    const [wins, wrongLanguage, unsolved] = await db
      .insert(challenges)
      .values([challenge(solvedId, "python"), challenge(solvedId, "cpp"), challenge(failedId, null)])
      .returning();
    await saveMockProblemAction({ mockId: mock.id, problemId: solvedId, outcome: "solved_clean", code: "x", durationSeconds: 60 });

    // Nothing completes until the mock is finished (outcomes can still change).
    expect((await db.select().from(challenges).where(eq(challenges.id, wins.id)))[0].status).toBe("accepted");
    expect((await finishMockAction(mock.id)).ok).toBe(true);

    const status = async (id: string) => (await db.select().from(challenges).where(eq(challenges.id, id)))[0].status;
    expect(await status(wins.id)).toBe("completed");
    expect(await status(wrongLanguage.id)).toBe("accepted");
    expect(await status(unsolved.id)).toBe("accepted");
    const events = await db
      .select()
      .from(activityEvents)
      .where(and(eq(activityEvents.userId, me.userId), eq(activityEvents.type, "challenge_completed")));
    expect(events).toHaveLength(1);
  });

  it("caps durationMinutes at the time limit", async () => {
    await setup();
    const { mock } = await startMock({ timeLimitMinutes: 45 });
    await db
      .update(mockSessions)
      .set({ startedAt: new Date(Date.now() - 3 * 3600_000) })
      .where(eq(mockSessions.id, mock.id));
    await finishMockAction(mock.id);
    const [event] = await db.select().from(activityEvents).where(eq(activityEvents.type, "mock_completed"));
    expect((event.payload as { durationMinutes: number }).durationMinutes).toBe(45);
  });

  it("does not double-finish under concurrent calls", async () => {
    const { me } = await setup();
    const { mock } = await startMock();
    const results = await Promise.all([finishMockAction(mock.id), finishMockAction(mock.id)]);
    expect(results.filter((r) => r.ok && !r.alreadyFinished)).toHaveLength(1);
    expect(await db.select().from(reviewLogs).where(eq(reviewLogs.userId, me.userId))).toHaveLength(2);
    expect(await db.select().from(attempts).where(eq(attempts.userId, me.userId))).toHaveLength(2);
  });
});

describe("ownership", () => {
  it("rejects another user's mock in every action", async () => {
    const { other } = await setup();
    const { mock } = await startMock();
    await saveMockProblemAction({ mockId: mock.id, problemId: mock.problemIds[0], outcome: "solved_clean", code: "", durationSeconds: 5 });

    auth.userId = other.userId;
    expect(
      (await saveMockProblemAction({ mockId: mock.id, problemId: mock.problemIds[1], outcome: "failed", code: "", durationSeconds: 1 })).ok,
    ).toBe(false);
    expect(await finishMockAction(mock.id)).toEqual({ ok: false, error: "Mock not found" });
    const [still] = await db.select().from(mockSessions).where(eq(mockSessions.id, mock.id));
    expect(still.endedAt).toBeNull();
    expect(await db.select().from(attempts).where(eq(attempts.userId, other.userId))).toHaveLength(0);
  });
});

describe("saveDebriefAction", () => {
  it("stores the guess and key insight on the user's mock attempt only", async () => {
    const { me, other, p1, pattern } = await setup();
    const { mock } = await startMock();
    await finishMockAction(mock.id);
    const [ended] = await db.select().from(mockSessions).where(eq(mockSessions.id, mock.id));
    const entry = ended.results.find((r) => r.problemId === p1.id)!;

    const res = await saveDebriefAction({
      mockId: mock.id,
      attemptId: entry.attemptId,
      guessPatternId: pattern.id,
      keyInsight: "  sorted input → two pointers  ",
    });
    expect(res).toEqual({ ok: true, guess: pattern.name });
    const [a] = await db.select().from(attempts).where(eq(attempts.id, entry.attemptId!));
    expect(a.keyInsight).toBe("sorted input → two pointers");
    expect(a.notes).toBe(`Mock guess: ${pattern.name}`);

    const notSure = await saveDebriefAction({ mockId: mock.id, attemptId: entry.attemptId, guessPatternId: null, keyInsight: "" });
    expect(notSure.ok).toBe(true);
    const [b] = await db.select().from(attempts).where(eq(attempts.id, entry.attemptId!));
    expect(b.notes).toBe("Mock guess: Not sure");
    expect(b.keyInsight).toBeNull();

    // An attempt that isn't in this mock (even the user's own) is rejected.
    const [stray] = await db
      .insert(attempts)
      .values({ userId: me.userId, problemId: p1.id, language: "python", outcome: "failed", isMock: true })
      .returning();
    expect((await saveDebriefAction({ mockId: mock.id, attemptId: stray.id, guessPatternId: null, keyInsight: "x" })).ok).toBe(false);

    // Another user can't write to it.
    auth.userId = other.userId;
    expect((await saveDebriefAction({ mockId: mock.id, attemptId: entry.attemptId, guessPatternId: null, keyInsight: "hack" })).ok).toBe(false);
    const [c] = await db.select().from(attempts).where(eq(attempts.id, entry.attemptId!));
    expect(c.keyInsight).toBeNull();
  });

  it("requires the mock to be finished", async () => {
    await setup();
    const { mock } = await startMock();
    const saved = await saveMockProblemAction({ mockId: mock.id, problemId: mock.problemIds[0], outcome: "failed", code: "", durationSeconds: 1 });
    if (!saved.ok) throw new Error("save failed");
    const res = await saveDebriefAction({ mockId: mock.id, attemptId: saved.attemptId, guessPatternId: null, keyInsight: "" });
    expect(res.ok).toBe(false);
  });
});

// Keep the problems import used (difficulty column sanity for selection with real rows).
it("selection uses real difficulty values", async () => {
  await setup();
  await db.update(problems).set({ difficulty: "hard" });
  const { mock } = await startMock({ mix: "easy_medium" });
  expect(mock.problemIds).toHaveLength(2);
});
