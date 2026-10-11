import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db", async () => (await import("@/test/db")).createDbModule());

import { db } from "@/db";
import { attempts, userSettings } from "@/db/schema";
import { createTestProblem, createTestUser, makeFriends, resetDb } from "@/test/db";
import { getProfileByUsername, getSharedSolution, getSolvedProblems, sharesSolutions } from "./queries";

beforeEach(async () => {
  await resetDb(db);
});

const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000);

describe("getProfileByUsername", () => {
  it("finds onboarded members case-insensitively", async () => {
    const u = await createTestUser(db, { username: "sam_k", bio: "hi" });
    await createTestUser(db, { username: "pending_one", onboarded: false });
    expect((await getProfileByUsername("SAM_K"))?.userId).toBe(u.userId);
    expect(await getProfileByUsername("pending_one")).toBeNull();
    expect(await getProfileByUsername("nobody")).toBeNull();
  });
});

describe("getSolvedProblems", () => {
  it("groups by problem × language with best outcome and fastest time, newest first", async () => {
    const u = await createTestUser(db);
    const p1 = await createTestProblem(db, "p-one");
    const p2 = await createTestProblem(db, "p-two");
    await db.insert(attempts).values([
      { userId: u.userId, problemId: p1.id, language: "cpp", outcome: "solved_hints", durationSeconds: 900, startedAt: minutesAgo(60) },
      { userId: u.userId, problemId: p1.id, language: "cpp", outcome: "solved_clean", durationSeconds: 1200, startedAt: minutesAgo(50) },
      { userId: u.userId, problemId: p1.id, language: "python", outcome: "failed", durationSeconds: 100, startedAt: minutesAgo(40) },
      { userId: u.userId, problemId: p2.id, language: "python", outcome: "solved_hints", durationSeconds: 300, startedAt: minutesAgo(10) },
    ]);
    const rows = await getSolvedProblems(u.userId);
    expect(rows.map((r) => [r.slug, r.language, r.bestOutcome, r.fastestSeconds])).toEqual([
      ["p-two", "python", "solved_hints", 300],
      ["p-one", "cpp", "solved_clean", 900],
    ]);
    expect(rows[0].lastSolvedAt).toBeInstanceOf(Date);
  });
});

describe("getSharedSolution", () => {
  it("respects friendship and the owner's share setting", async () => {
    const owner = await createTestUser(db);
    const friend = await createTestUser(db);
    const stranger = await createTestUser(db);
    await makeFriends(db, owner.userId, friend.userId);
    const p = await createTestProblem(db);
    await db.insert(attempts).values([
      { userId: owner.userId, problemId: p.id, language: "cpp", outcome: "solved_clean", code: "old", startedAt: minutesAgo(30) },
      { userId: owner.userId, problemId: p.id, language: "cpp", outcome: "solved_hints", code: "new", startedAt: minutesAgo(5) },
      { userId: owner.userId, problemId: p.id, language: "cpp", outcome: "failed", code: "broken", startedAt: minutesAgo(1) },
    ]);

    expect(await sharesSolutions(owner.userId)).toBe(true); // no settings row yet → default
    expect((await getSharedSolution(friend.userId, owner.userId, p.id, "cpp"))?.code).toBe("new");
    expect(await getSharedSolution(friend.userId, owner.userId, p.id, "python")).toBeNull();
    expect(await getSharedSolution(stranger.userId, owner.userId, p.id, "cpp")).toBeNull();

    await db.insert(userSettings).values({ userId: owner.userId, shareSolutionsWithFriends: false });
    expect(await getSharedSolution(friend.userId, owner.userId, p.id, "cpp")).toBeNull();
    expect((await getSharedSolution(owner.userId, owner.userId, p.id, "cpp"))?.code).toBe("new");
  });
});
