import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db", async () => (await import("@/test/db")).createDbModule());

import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { activityEvents, attempts, challenges } from "@/db/schema";
import { createTestProblem, createTestUser, makeFriends, resetDb } from "@/test/db";
import type { AttemptOutcome, Language } from "@/types";
import {
  completeChallengesForAttempt,
  createChallengeFor,
  getChallengeTargets,
  listChallengesFor,
  reconcileChallengesFor,
  respondToChallengeFor,
  searchProblemsForChallenge,
} from "./challenges";

beforeEach(async () => {
  await resetDb(db);
});

async function setup() {
  const alice = await createTestUser(db, { displayName: "Alice" });
  const bob = await createTestUser(db, { displayName: "Bob" });
  await makeFriends(db, alice.userId, bob.userId);
  const problem = await createTestProblem(db);
  return { alice, bob, problem };
}

async function insertAttempt(
  userId: string,
  problemId: string,
  opts: { language?: Language; outcome?: AttemptOutcome; durationSeconds?: number; startedAt?: Date } = {},
) {
  const [row] = await db
    .insert(attempts)
    .values({
      userId,
      problemId,
      language: opts.language ?? "python",
      outcome: opts.outcome ?? "solved_clean",
      durationSeconds: opts.durationSeconds ?? 600,
      ...(opts.startedAt ? { startedAt: opts.startedAt } : {}),
    })
    .returning();
  return row;
}

async function events(type: "challenge_sent" | "challenge_completed") {
  return db.select().from(activityEvents).where(eq(activityEvents.type, type));
}

async function acceptedChallenge(language: Language | null = null) {
  const ctx = await setup();
  const { challenge } = await createChallengeFor(ctx.alice.userId, {
    toUserId: ctx.bob.userId,
    problemId: ctx.problem.id,
    language,
  });
  await respondToChallengeFor(ctx.bob.userId, challenge.id, true);
  return { ...ctx, challenge };
}

async function statusOf(id: string) {
  const [row] = await db.select().from(challenges).where(eq(challenges.id, id));
  return row;
}

describe("createChallengeFor", () => {
  it("requires an accepted friendship and not self", async () => {
    const { alice, problem } = await setup();
    const stranger = await createTestUser(db);
    const pending = await createTestUser(db);
    await makeFriends(db, alice.userId, pending.userId, "pending");

    await expect(
      createChallengeFor(alice.userId, { toUserId: stranger.userId, problemId: problem.id, language: null }),
    ).rejects.toThrow(/friends/);
    await expect(
      createChallengeFor(alice.userId, { toUserId: pending.userId, problemId: problem.id, language: null }),
    ).rejects.toThrow(/friends/);
    await expect(
      createChallengeFor(alice.userId, { toUserId: alice.userId, problemId: problem.id, language: null }),
    ).rejects.toThrow(/yourself/);
  });

  it("requires the problem to exist and caps the message", async () => {
    const { alice, bob, problem } = await setup();
    await expect(
      createChallengeFor(alice.userId, { toUserId: bob.userId, problemId: crypto.randomUUID(), language: null }),
    ).rejects.toThrow(/Problem not found/);
    await expect(
      createChallengeFor(alice.userId, { toUserId: bob.userId, problemId: problem.id, language: null, message: "x".repeat(281) }),
    ).rejects.toThrow(/280/);
  });

  it("posts challenge_sent with the documented payload and trims the message", async () => {
    const { alice, bob, problem } = await setup();
    const { challenge, created } = await createChallengeFor(alice.userId, {
      toUserId: bob.userId,
      problemId: problem.id,
      language: "cpp",
      message: "  beat 10 minutes  ",
    });
    expect(created).toBe(true);
    expect(challenge).toMatchObject({ status: "pending", language: "cpp", message: "beat 10 minutes" });

    const sent = await events("challenge_sent");
    expect(sent).toHaveLength(1);
    expect(sent[0].userId).toBe(alice.userId);
    expect(sent[0].payload).toEqual({
      challengeId: challenge.id,
      toUserId: bob.userId,
      problemId: problem.id,
      slug: problem.slug,
      title: problem.title,
      language: "cpp",
    });
  });

  it("returns the existing open challenge instead of a duplicate", async () => {
    const { alice, bob, problem } = await setup();
    const first = await createChallengeFor(alice.userId, { toUserId: bob.userId, problemId: problem.id, language: null });
    const again = await createChallengeFor(alice.userId, { toUserId: bob.userId, problemId: problem.id, language: null });
    expect(again.created).toBe(false);
    expect(again.challenge.id).toBe(first.challenge.id);

    await respondToChallengeFor(bob.userId, first.challenge.id, true);
    const whileAccepted = await createChallengeFor(alice.userId, { toUserId: bob.userId, problemId: problem.id, language: "python" });
    expect(whileAccepted.challenge.id).toBe(first.challenge.id);
    expect(await events("challenge_sent")).toHaveLength(1);

    // Once it's no longer open, a new one can be sent; the reverse direction is independent.
    await db.update(challenges).set({ status: "declined" }).where(eq(challenges.id, first.challenge.id));
    const fresh = await createChallengeFor(alice.userId, { toUserId: bob.userId, problemId: problem.id, language: null });
    expect(fresh.created).toBe(true);
    const reverse = await createChallengeFor(bob.userId, { toUserId: alice.userId, problemId: problem.id, language: null });
    expect(reverse.created).toBe(true);
  });
});

describe("respondToChallengeFor", () => {
  it("lets only the recipient respond, and only while pending", async () => {
    const { alice, bob, problem } = await setup();
    const { challenge } = await createChallengeFor(alice.userId, { toUserId: bob.userId, problemId: problem.id, language: null });

    await expect(respondToChallengeFor(alice.userId, challenge.id, true)).rejects.toThrow(/not found/);
    expect((await respondToChallengeFor(bob.userId, challenge.id, true)).status).toBe("accepted");
    await expect(respondToChallengeFor(bob.userId, challenge.id, false)).rejects.toThrow(/not found/);

    const other = await createTestProblem(db);
    const second = await createChallengeFor(alice.userId, { toUserId: bob.userId, problemId: other.id, language: null });
    expect((await respondToChallengeFor(bob.userId, second.challenge.id, false)).status).toBe("declined");
  });
});

describe("completeChallengesForAttempt", () => {
  it("completes an accepted challenge and posts challenge_completed once (idempotent)", async () => {
    const { alice, bob, problem, challenge } = await acceptedChallenge("python");
    const attempt = await insertAttempt(bob.userId, problem.id, { language: "python", outcome: "solved_hints" });

    expect(await completeChallengesForAttempt(attempt.id)).toEqual([challenge.id]);
    const row = await statusOf(challenge.id);
    expect(row.status).toBe("completed");
    expect(row.completedAttemptId).toBe(attempt.id);
    expect(row.completedAt).toBeInstanceOf(Date);

    expect(await completeChallengesForAttempt(attempt.id)).toEqual([]);
    const done = await events("challenge_completed");
    expect(done).toHaveLength(1);
    expect(done[0].userId).toBe(bob.userId);
    expect(done[0].payload).toEqual({
      challengeId: challenge.id,
      fromUserId: alice.userId,
      problemId: problem.id,
      slug: problem.slug,
      title: problem.title,
      language: "python",
      outcome: "solved_hints",
      attemptId: attempt.id,
    });
  });

  it("ignores pending challenges, other problems, other users and unsolved outcomes", async () => {
    const { alice, bob, problem } = await setup();
    const { challenge } = await createChallengeFor(alice.userId, { toUserId: bob.userId, problemId: problem.id, language: null });

    // Still pending.
    const early = await insertAttempt(bob.userId, problem.id);
    expect(await completeChallengesForAttempt(early.id)).toEqual([]);

    await respondToChallengeFor(bob.userId, challenge.id, true);
    const other = await createTestProblem(db);
    expect(await completeChallengesForAttempt((await insertAttempt(bob.userId, other.id)).id)).toEqual([]);
    expect(await completeChallengesForAttempt((await insertAttempt(alice.userId, problem.id)).id)).toEqual([]);
    for (const outcome of ["failed", "read_solution"] as const) {
      expect(await completeChallengesForAttempt((await insertAttempt(bob.userId, problem.id, { outcome })).id)).toEqual([]);
    }
    expect(await completeChallengesForAttempt(crypto.randomUUID())).toEqual([]);
    expect((await statusOf(challenge.id)).status).toBe("accepted");
    expect(await events("challenge_completed")).toHaveLength(0);
  });

  it("requires the challenge language when set; null accepts any", async () => {
    const strict = await acceptedChallenge("cpp");
    const wrong = await insertAttempt(strict.bob.userId, strict.problem.id, { language: "python" });
    expect(await completeChallengesForAttempt(wrong.id)).toEqual([]);
    const right = await insertAttempt(strict.bob.userId, strict.problem.id, { language: "cpp" });
    expect(await completeChallengesForAttempt(right.id)).toEqual([strict.challenge.id]);

    await resetDb(db);
    const either = await acceptedChallenge(null);
    const any = await insertAttempt(either.bob.userId, either.problem.id, { language: "cpp" });
    expect(await completeChallengesForAttempt(any.id)).toEqual([either.challenge.id]);
  });

  it("ignores attempts started before the challenge was created", async () => {
    const { bob, problem, challenge } = await acceptedChallenge(null);
    const old = await insertAttempt(bob.userId, problem.id, { startedAt: new Date(Date.now() - 86_400_000) });
    expect(await completeChallengesForAttempt(old.id)).toEqual([]);
    expect((await statusOf(challenge.id)).status).toBe("accepted");
  });

  it("completes every matching challenge from different friends at once", async () => {
    const { alice, bob, problem, challenge } = await acceptedChallenge(null);
    const carol = await createTestUser(db, { displayName: "Carol" });
    await makeFriends(db, carol.userId, bob.userId);
    const second = await createChallengeFor(carol.userId, { toUserId: bob.userId, problemId: problem.id, language: "python" });
    await respondToChallengeFor(bob.userId, second.challenge.id, true);

    const attempt = await insertAttempt(bob.userId, problem.id, { language: "python" });
    expect((await completeChallengesForAttempt(attempt.id)).sort()).toEqual([challenge.id, second.challenge.id].sort());
    const done = await events("challenge_completed");
    expect(done.map((e) => (e.payload as { fromUserId: string }).fromUserId).sort()).toEqual(
      [alice.userId, carol.userId].sort(),
    );
  });
});

describe("reconcileChallengesFor", () => {
  it("completes accepted challenges with the latest qualifying attempt, once", async () => {
    const { bob, problem, challenge } = await acceptedChallenge("python");
    const before = await insertAttempt(bob.userId, problem.id, { startedAt: new Date(Date.now() - 86_400_000) });
    await insertAttempt(bob.userId, problem.id, { language: "cpp" });
    await insertAttempt(bob.userId, problem.id, { outcome: "failed" });
    const first = await insertAttempt(bob.userId, problem.id, { startedAt: new Date(Date.now() + 1_000) });
    const latest = await insertAttempt(bob.userId, problem.id, { startedAt: new Date(Date.now() + 5_000), outcome: "solved_hints" });

    expect(await reconcileChallengesFor(bob.userId)).toEqual([challenge.id]);
    const row = await statusOf(challenge.id);
    expect(row.status).toBe("completed");
    expect(row.completedAttemptId).toBe(latest.id);
    expect([before.id, first.id]).not.toContain(row.completedAttemptId);

    expect(await reconcileChallengesFor(bob.userId)).toEqual([]);
    expect(await completeChallengesForAttempt(latest.id)).toEqual([]);
    const done = await events("challenge_completed");
    expect(done).toHaveLength(1);
    expect(done[0].payload).toMatchObject({ attemptId: latest.id, outcome: "solved_hints", language: "python" });
  });

  it("does nothing without a qualifying attempt or for pending challenges", async () => {
    const { alice, bob, problem } = await setup();
    await createChallengeFor(alice.userId, { toUserId: bob.userId, problemId: problem.id, language: null });
    await insertAttempt(bob.userId, problem.id);
    expect(await reconcileChallengesFor(bob.userId)).toEqual([]);
    expect(await reconcileChallengesFor(alice.userId)).toEqual([]);
  });
});

describe("listChallengesFor", () => {
  it("buckets incoming, sent and completed with profiles and problem", async () => {
    const { alice, bob, problem } = await setup();
    const p2 = await createTestProblem(db);
    const p3 = await createTestProblem(db);
    const pending = await createChallengeFor(alice.userId, { toUserId: bob.userId, problemId: problem.id, language: null, message: "go" });
    const accepted = await createChallengeFor(alice.userId, { toUserId: bob.userId, problemId: p2.id, language: "cpp" });
    await respondToChallengeFor(bob.userId, accepted.challenge.id, true);
    const declined = await createChallengeFor(alice.userId, { toUserId: bob.userId, problemId: p3.id, language: null });
    await respondToChallengeFor(bob.userId, declined.challenge.id, false);

    const forBob = await listChallengesFor(bob.userId);
    expect(forBob.incoming.map((c) => c.id).sort()).toEqual([pending.challenge.id, accepted.challenge.id].sort());
    expect(forBob.sent).toEqual([]);
    expect(forBob.completed).toEqual([]);
    const item = forBob.incoming.find((c) => c.id === pending.challenge.id)!;
    expect(item).toMatchObject({
      status: "pending",
      language: null,
      message: "go",
      direction: "incoming",
      problem: { id: problem.id, slug: problem.slug, title: problem.title, difficulty: "easy" },
      other: { userId: alice.userId, displayName: "Alice", username: alice.username },
    });

    const forAlice = await listChallengesFor(alice.userId);
    expect(forAlice.incoming).toEqual([]);
    expect(forAlice.sent.map((c) => c.id)).toEqual([declined.challenge.id, accepted.challenge.id, pending.challenge.id]);
    expect(forAlice.sent.map((c) => c.status)).toEqual(["declined", "accepted", "pending"]);
    expect(forAlice.sent[0].other.userId).toBe(bob.userId);
  });

  it("includes side-by-side comparison data for completed challenges", async () => {
    const { alice, bob, problem, challenge } = await acceptedChallenge("python");
    // Challenger: a failed fast one, two solves (the faster wins), and a faster C++ solve that doesn't count.
    await insertAttempt(alice.userId, problem.id, { language: "python", outcome: "failed", durationSeconds: 60 });
    await insertAttempt(alice.userId, problem.id, { language: "python", outcome: "solved_clean", durationSeconds: 1200 });
    const best = await insertAttempt(alice.userId, problem.id, { language: "python", outcome: "solved_hints", durationSeconds: 900 });
    await insertAttempt(alice.userId, problem.id, { language: "cpp", outcome: "solved_clean", durationSeconds: 100 });
    const solve = await insertAttempt(bob.userId, problem.id, { language: "python", outcome: "solved_clean", durationSeconds: 600 });
    await completeChallengesForAttempt(solve.id);

    for (const viewer of [alice.userId, bob.userId]) {
      const { completed, incoming } = await listChallengesFor(viewer);
      expect(incoming).toEqual([]);
      expect(completed).toHaveLength(1);
      expect(completed[0]).toMatchObject({
        id: challenge.id,
        status: "completed",
        from: { userId: alice.userId },
        to: { userId: bob.userId },
        recipientAttempt: { attemptId: solve.id, outcome: "solved_clean", durationSeconds: 600, language: "python" },
        challengerAttempt: { attemptId: best.id, outcome: "solved_hints", durationSeconds: 900, language: "python" },
      });
    }
    expect((await listChallengesFor(alice.userId)).sent[0].status).toBe("completed");
  });

  it("returns a null challenger attempt when they never tried, and prefers unsolved over nothing", async () => {
    const { alice, bob, problem, challenge } = await acceptedChallenge(null);
    const solve = await insertAttempt(bob.userId, problem.id, { language: "cpp" });
    await completeChallengesForAttempt(solve.id);
    expect((await listChallengesFor(bob.userId)).completed[0].challengerAttempt).toBeNull();

    const failed = await insertAttempt(alice.userId, problem.id, { outcome: "failed", durationSeconds: 300 });
    const [item] = (await listChallengesFor(bob.userId)).completed;
    expect(item.id).toBe(challenge.id);
    expect(item.challengerAttempt).toMatchObject({ attemptId: failed.id, outcome: "failed" });
  });
});

describe("pickers", () => {
  it("lists friends as targets and searches problems by title or slug", async () => {
    const { alice, bob, problem } = await setup();
    const stranger = await createTestUser(db);
    expect((await getChallengeTargets(alice.userId)).map((f) => f.userId)).toEqual([bob.userId]);
    expect(await getChallengeTargets(stranger.userId)).toEqual([]);

    expect((await searchProblemsForChallenge(problem.slug.toUpperCase())).map((p) => p.id)).toEqual([problem.id]);
    expect(await searchProblemsForChallenge("   ")).toEqual([]);
    expect(await searchProblemsForChallenge("%")).toEqual([]);
  });

  it("keeps the rows of other users' challenges out of the lists", async () => {
    const { alice, bob, problem } = await setup();
    const carol = await createTestUser(db);
    await makeFriends(db, alice.userId, carol.userId);
    await createChallengeFor(alice.userId, { toUserId: carol.userId, problemId: problem.id, language: null });
    const forBob = await listChallengesFor(bob.userId);
    expect([...forBob.incoming, ...forBob.sent, ...forBob.completed]).toEqual([]);
    const rows = await db.select().from(challenges).where(and(eq(challenges.toUserId, carol.userId)));
    expect(rows).toHaveLength(1);
  });
});
