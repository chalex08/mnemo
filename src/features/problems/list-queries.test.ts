import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db", async () => (await import("@/test/db")).createDbModule());

import { db } from "@/db";
import { attempts, problemPatterns } from "@/db/schema";
import { ensureReviewItem, recordReview } from "@/lib/srs";
import { createTestPattern, createTestProblem, createTestUser, resetDb } from "@/test/db";
import { getProblemListRows } from "./list-queries";

const DAY = 86_400_000;

beforeEach(() => resetDb(db));

describe("getProblemListRows", () => {
  it("returns all problems with patterns and status from the user's own attempts and due items", async () => {
    const me = await createTestUser(db);
    const other = await createTestUser(db);
    const tp = await createTestPattern(db, "two-pointers");
    const sw = await createTestPattern(db, "sliding-window");
    const a = await createTestProblem(db, "a-problem");
    const b = await createTestProblem(db, "b-problem");
    const c = await createTestProblem(db, "c-problem");
    await db.insert(problemPatterns).values([
      { problemId: a.id, patternId: tp.id },
      { problemId: a.id, patternId: sw.id },
      { problemId: b.id, patternId: sw.id },
    ]);

    const t = (daysAgo: number) => new Date(Date.now() - daysAgo * DAY);
    await db.insert(attempts).values([
      // me: A in python mastered (two clean), A in cpp struggling
      { userId: me.userId, problemId: a.id, language: "python", outcome: "solved_clean", startedAt: t(5) },
      { userId: me.userId, problemId: a.id, language: "python", outcome: "solved_clean", startedAt: t(2) },
      { userId: me.userId, problemId: a.id, language: "cpp", outcome: "failed", startedAt: t(1) },
      // me: B in python learning, mock attempts count too
      { userId: me.userId, problemId: b.id, language: "python", outcome: "solved_hints", startedAt: t(3), isMock: true },
      // other user: lots of attempts that must not leak into my rows
      { userId: other.userId, problemId: c.id, language: "python", outcome: "read_solution", startedAt: t(1) },
      { userId: other.userId, problemId: b.id, language: "cpp", outcome: "solved_clean", startedAt: t(1) },
    ]);

    // Due for me: B in python (reviewed long ago -> due now). Not due: A in python (reviewed just now).
    await recordReview(me.userId, "problem", b.id, "good", 1000, "python", t(60));
    await recordReview(me.userId, "problem", a.id, "good", 1000, "python");
    // Due for the other user only (a new card is due immediately).
    await ensureReviewItem(other.userId, "problem", a.id, "python");
    await ensureReviewItem(other.userId, "problem", c.id, "cpp");

    const rows = await getProblemListRows(me.userId);
    expect(rows.map((r) => r.slug)).toEqual(["a-problem", "b-problem", "c-problem"]);

    const [ra, rb, rc] = rows;
    expect(ra.patterns.map((p) => p.slug).sort()).toEqual(["sliding-window", "two-pointers"]);
    expect(rb.patterns).toEqual([{ slug: "sliding-window", name: "sliding-window" }]);
    expect(rc.patterns).toEqual([]);
    expect(ra.difficulty).toBe("easy");
    expect(ra.lists).toEqual([]);

    expect(ra.status.python).toMatchObject({ status: "mastered", due: false, attemptCount: 2, lastOutcome: "solved_clean" });
    expect(ra.status.cpp).toMatchObject({ status: "struggling", struggling: true, attemptCount: 1, lastOutcome: "failed" });

    expect(rb.status.python).toMatchObject({ status: "due", due: true, attemptCount: 1, lastOutcome: "solved_hints" });
    expect(rb.status.cpp).toMatchObject({ status: "unattempted", due: false, attemptCount: 0, lastAttemptAt: null });

    expect(rc.status.python).toMatchObject({ status: "unattempted", due: false, attemptCount: 0 });
    expect(rc.status.cpp).toMatchObject({ status: "unattempted", due: false, attemptCount: 0 });

    // The other user sees their own data.
    const theirs = await getProblemListRows(other.userId);
    const theirC = theirs.find((r) => r.slug === "c-problem")!;
    expect(theirC.status.python).toMatchObject({ status: "struggling", attemptCount: 1 });
    expect(theirC.status.cpp).toMatchObject({ status: "unattempted", due: true });
    const theirA = theirs.find((r) => r.slug === "a-problem")!;
    expect(theirA.status.python).toMatchObject({ status: "unattempted", due: true, attemptCount: 0 });
  });

  it("returns an empty list when there are no problems", async () => {
    const me = await createTestUser(db);
    expect(await getProblemListRows(me.userId)).toEqual([]);
  });
});
