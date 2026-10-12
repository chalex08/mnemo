import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db", async () => (await import("@/test/db")).createDbModule());
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const auth = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/auth", () => ({
  getCurrentUser: vi.fn(async () => ({ id: auth.userId, email: null, isAdmin: false, profile: {} })),
}));
const sessions = vi.hoisted(() => ({ endStudySession: vi.fn(async () => ({})) }));
vi.mock("@/lib/sessions", () => sessions);

import { db } from "@/db";
import { activityEvents, attempts, challenges, mistakes, problemPatterns, reviewItems, userSettings } from "@/db/schema";
import { createTestPattern, createTestProblem, createTestUser, makeFriends, resetDb } from "@/test/db";
import { getFriendSolutionCodeAction, saveAttemptAction } from "./actions";

beforeEach(async () => {
  await resetDb(db);
  sessions.endStudySession.mockClear();
});

function base(problemId: string, overrides: Record<string, unknown> = {}) {
  return {
    problemId,
    language: "python",
    outcome: "solved_clean",
    code: "print(1)",
    keyInsight: "  use a hash map  ",
    durationSeconds: 600,
    ...overrides,
  };
}

describe("saveAttemptAction", () => {
  it("saves the attempt, schedules the review per language and posts problem_solved then problem_redo", async () => {
    const me = await createTestUser(db);
    auth.userId = me.userId;
    const problem = await createTestProblem(db);

    const before = Date.now();
    const first = await saveAttemptAction(base(problem.id, { studySessionId: crypto.randomUUID() }));
    const [row] = await db.select().from(attempts).where(eq(attempts.id, first.attemptId));
    expect(row.userId).toBe(me.userId);
    expect(row.language).toBe("python");
    expect(row.keyInsight).toBe("use a hash map");
    expect(row.isMock).toBe(false);
    expect(row.startedAt.getTime()).toBeLessThanOrEqual(before - 600_000 + 5_000);
    expect(sessions.endStudySession).toHaveBeenCalledTimes(1);

    const items = await db.select().from(reviewItems).where(eq(reviewItems.refId, problem.id));
    expect(items).toHaveLength(1);
    expect(items[0].itemType).toBe("problem");
    expect(items[0].language).toBe("python");
    expect(items[0].reps).toBe(1);

    expect(first.activity).toBe("problem_solved");
    expect(first.pastInsights).toEqual([]);
    expect(first.otherLanguageSolution).toBeNull();

    const second = await saveAttemptAction(base(problem.id, { outcome: "solved_hints", keyInsight: "two pass" }));
    expect(second.activity).toBe("problem_redo");
    expect(second.pastInsights.map((p) => p.keyInsight)).toEqual(["use a hash map"]);

    const events = await db
      .select({ type: activityEvents.type, payload: activityEvents.payload })
      .from(activityEvents)
      .where(eq(activityEvents.userId, me.userId));
    expect(events.map((e) => e.type).sort()).toEqual(["problem_redo", "problem_solved"]);
    const solved = events.find((e) => e.type === "problem_solved")!;
    expect(solved.payload).toMatchObject({
      attemptId: first.attemptId,
      problemId: problem.id,
      slug: problem.slug,
      title: problem.title,
      language: "python",
      outcome: "solved_clean",
      durationSeconds: 600,
    });
  });

  it("posts nothing for a first failed attempt, requires recall code, and returns the other-language solve", async () => {
    const me = await createTestUser(db);
    auth.userId = me.userId;
    const problem = await createTestProblem(db);

    await expect(saveAttemptAction(base(problem.id, { outcome: "failed", code: "   " }))).rejects.toThrow();

    const failed = await saveAttemptAction(base(problem.id, { outcome: "failed", code: "recalled" }));
    expect(failed.activity).toBeNull();
    expect(await db.select().from(activityEvents).where(eq(activityEvents.userId, me.userId))).toHaveLength(0);

    await saveAttemptAction(base(problem.id, { language: "cpp", code: "int main(){}", keyInsight: "cpp insight" }));
    const py = await saveAttemptAction(base(problem.id, { language: "python" }));
    // Python: earlier failed attempt but no solve → first solve in Python.
    expect(py.activity).toBe("problem_solved");
    expect(py.otherLanguageSolution).toMatchObject({ language: "cpp", code: "int main(){}", keyInsight: "cpp insight" });

    const items = await db
      .select({ language: reviewItems.language })
      .from(reviewItems)
      .where(eq(reviewItems.refId, problem.id));
    expect(items.map((i) => i.language).sort()).toEqual(["cpp", "python"]);
  });

  it("logs a mistake that inherits the attempt language and ignores foreign patterns", async () => {
    const me = await createTestUser(db);
    auth.userId = me.userId;
    const problem = await createTestProblem(db);
    const pattern = await createTestPattern(db);
    const otherPattern = await createTestPattern(db);
    await db.insert(problemPatterns).values({ problemId: problem.id, patternId: pattern.id });

    const r1 = await saveAttemptAction(
      base(problem.id, {
        language: "cpp",
        outcome: "read_solution",
        mistake: { category: "language_syntax", patternId: pattern.id, note: "forgot semicolon" },
      }),
    );
    const r2 = await saveAttemptAction(
      base(problem.id, { language: "cpp", mistake: { category: "edge_case", patternId: otherPattern.id } }),
    );
    const rows = await db.select().from(mistakes).where(eq(mistakes.userId, me.userId));
    const m1 = rows.find((m) => m.attemptId === r1.attemptId)!;
    const m2 = rows.find((m) => m.attemptId === r2.attemptId)!;
    expect(m1).toMatchObject({ language: "cpp", category: "language_syntax", patternId: pattern.id, note: "forgot semicolon" });
    expect(m2).toMatchObject({ language: "cpp", category: "edge_case", patternId: null });
  });

  it("completes accepted challenges in a matching language on a solve (social's rules)", async () => {
    const me = await createTestUser(db);
    const friend = await createTestUser(db);
    auth.userId = me.userId;
    await makeFriends(db, me.userId, friend.userId);
    const problem = await createTestProblem(db);
    const acceptedAt = new Date(Date.now() - 3_600_000); // before the attempts below start
    const [anyLang] = await db
      .insert(challenges)
      .values({ fromUserId: friend.userId, toUserId: me.userId, problemId: problem.id, language: null, status: "accepted", acceptedAt })
      .returning();
    const [cppOnly] = await db
      .insert(challenges)
      .values({ fromUserId: friend.userId, toUserId: me.userId, problemId: problem.id, language: "cpp", status: "accepted", acceptedAt })
      .returning();
    const [pending] = await db
      .insert(challenges)
      .values({ fromUserId: friend.userId, toUserId: me.userId, problemId: problem.id, language: null })
      .returning();

    const failed = await saveAttemptAction(base(problem.id, { outcome: "failed", code: "x" }));
    expect(failed.completedChallengeIds).toEqual([]);

    const solved = await saveAttemptAction(base(problem.id, { language: "python" }));
    expect(solved.completedChallengeIds).toEqual([anyLang.id]);
    const [c1] = await db.select().from(challenges).where(eq(challenges.id, anyLang.id));
    const [c2] = await db.select().from(challenges).where(eq(challenges.id, cppOnly.id));
    expect(c1).toMatchObject({ status: "completed", completedAttemptId: solved.attemptId });
    expect(c1.completedAt).toBeInstanceOf(Date);
    expect(c2.status).toBe("accepted");
    const [c3] = await db.select().from(challenges).where(eq(challenges.id, pending.id));
    expect(c3.status).toBe("pending"); // never completes before it is accepted

    const [event] = await db
      .select({ payload: activityEvents.payload })
      .from(activityEvents)
      .where(and(eq(activityEvents.userId, me.userId), eq(activityEvents.type, "challenge_completed")));
    expect(event.payload).toEqual({
      challengeId: anyLang.id,
      fromUserId: friend.userId,
      problemId: problem.id,
      slug: problem.slug,
      title: problem.title,
      language: "python",
      outcome: "solved_clean",
      attemptId: solved.attemptId,
    });
  });

  it("rejects invalid input", async () => {
    const me = await createTestUser(db);
    auth.userId = me.userId;
    const problem = await createTestProblem(db);
    await expect(saveAttemptAction(base(problem.id, { keyInsight: "  " }))).rejects.toThrow();
    await expect(saveAttemptAction(base(problem.id, { keyInsight: "x".repeat(201) }))).rejects.toThrow();
    await expect(saveAttemptAction(base(problem.id, { durationSeconds: 5 * 3600 }))).rejects.toThrow();
    await expect(saveAttemptAction(base(problem.id, { language: "java" }))).rejects.toThrow();
    await expect(saveAttemptAction(base(crypto.randomUUID()))).rejects.toThrow(/not found/);
  });
});

describe("getFriendSolutionCodeAction", () => {
  it("returns a friend's code only after I attempted and while they share", async () => {
    const me = await createTestUser(db);
    const friend = await createTestUser(db);
    const stranger = await createTestUser(db);
    await makeFriends(db, me.userId, friend.userId);
    const problem = await createTestProblem(db);
    const [fa] = await db
      .insert(attempts)
      .values({ userId: friend.userId, problemId: problem.id, language: "cpp", outcome: "solved_clean", code: "friend code" })
      .returning();
    const [sa] = await db
      .insert(attempts)
      .values({ userId: stranger.userId, problemId: problem.id, language: "cpp", outcome: "solved_clean", code: "s" })
      .returning();
    auth.userId = me.userId;

    expect(await getFriendSolutionCodeAction(fa.id)).toBeNull();
    await saveAttemptAction(base(problem.id, { outcome: "failed", code: "mine" }));
    expect(await getFriendSolutionCodeAction(fa.id)).toEqual({ attemptId: fa.id, language: "cpp", code: "friend code" });
    expect(await getFriendSolutionCodeAction(sa.id)).toBeNull();

    await db.insert(userSettings).values({ userId: friend.userId, shareSolutionsWithFriends: false });
    expect(await getFriendSolutionCodeAction(fa.id)).toBeNull();
    await expect(getFriendSolutionCodeAction("not-a-uuid")).rejects.toThrow();
  });
});
