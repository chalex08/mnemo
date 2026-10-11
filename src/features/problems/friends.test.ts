import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db", async () => (await import("@/test/db")).createDbModule());

import { db } from "@/db";
import { attempts, userSettings } from "@/db/schema";
import { createTestProblem, createTestUser, makeFriends, resetDb } from "@/test/db";
import type { NewAttempt } from "@/types";
import { getFriendSolutions } from "./friends";

beforeEach(() => resetDb(db));

async function attempt(values: Omit<NewAttempt, "outcome"> & Partial<Pick<NewAttempt, "outcome">>) {
  const [row] = await db
    .insert(attempts)
    .values({ outcome: "solved_clean", ...values })
    .returning();
  return row;
}

describe("getFriendSolutions", () => {
  it("is empty until the viewer has attempted the problem", async () => {
    const me = await createTestUser(db);
    const friend = await createTestUser(db);
    await makeFriends(db, friend.userId, me.userId);
    const problem = await createTestProblem(db);
    await attempt({ userId: friend.userId, problemId: problem.id, language: "cpp" });

    expect(await getFriendSolutions(me.userId, problem.id)).toEqual([]);
    await attempt({ userId: me.userId, problemId: problem.id, language: "python", outcome: "failed" });
    const rows = await getFriendSolutions(me.userId, problem.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ userId: friend.userId, username: friend.username, language: "cpp" });
    expect(rows[0]).not.toHaveProperty("code");
  });

  it("returns the latest solve per friend per language, excluding non-solves and mocks", async () => {
    const me = await createTestUser(db);
    const friend = await createTestUser(db);
    await makeFriends(db, me.userId, friend.userId);
    const problem = await createTestProblem(db);
    const other = await createTestProblem(db);
    await attempt({ userId: me.userId, problemId: problem.id, language: "cpp", outcome: "read_solution" });

    const t = (m: number) => new Date(Date.UTC(2026, 0, 1, 0, m));
    await attempt({ userId: friend.userId, problemId: problem.id, language: "cpp", startedAt: t(1), keyInsight: "old" });
    const newest = await attempt({
      userId: friend.userId,
      problemId: problem.id,
      language: "cpp",
      outcome: "solved_hints",
      startedAt: t(2),
      keyInsight: "new",
    });
    await attempt({ userId: friend.userId, problemId: problem.id, language: "cpp", outcome: "failed", startedAt: t(3) });
    await attempt({ userId: friend.userId, problemId: problem.id, language: "cpp", isMock: true, startedAt: t(4) });
    const py = await attempt({ userId: friend.userId, problemId: problem.id, language: "python", startedAt: t(5) });
    await attempt({ userId: friend.userId, problemId: other.id, language: "python", startedAt: t(6) });

    const rows = await getFriendSolutions(me.userId, problem.id);
    expect(rows.map((r) => r.attemptId)).toEqual([py.id, newest.id]);
    expect(rows[1]).toMatchObject({ keyInsight: "new", outcome: "solved_hints" });
  });

  it("respects share_solutions_with_friends (missing row = share)", async () => {
    const me = await createTestUser(db);
    const sharer = await createTestUser(db);
    const noRow = await createTestUser(db);
    const hider = await createTestUser(db);
    for (const f of [sharer, noRow, hider]) await makeFriends(db, me.userId, f.userId);
    await db.insert(userSettings).values([
      { userId: sharer.userId, shareSolutionsWithFriends: true },
      { userId: hider.userId, shareSolutionsWithFriends: false },
    ]);
    const problem = await createTestProblem(db);
    await attempt({ userId: me.userId, problemId: problem.id, language: "cpp" });
    for (const f of [sharer, noRow, hider]) await attempt({ userId: f.userId, problemId: problem.id, language: "cpp" });

    const ids = (await getFriendSolutions(me.userId, problem.id)).map((r) => r.userId).sort();
    expect(ids).toEqual([sharer.userId, noRow.userId].sort());
  });

  it("excludes non-friends, pending/declined friendships and the viewer", async () => {
    const me = await createTestUser(db);
    const stranger = await createTestUser(db);
    const pending = await createTestUser(db);
    const declined = await createTestUser(db);
    await makeFriends(db, me.userId, pending.userId, "pending");
    await makeFriends(db, declined.userId, me.userId, "declined");
    const problem = await createTestProblem(db);
    for (const u of [me, stranger, pending, declined]) {
      await attempt({ userId: u.userId, problemId: problem.id, language: "python" });
    }
    expect(await getFriendSolutions(me.userId, problem.id)).toEqual([]);
  });
});
