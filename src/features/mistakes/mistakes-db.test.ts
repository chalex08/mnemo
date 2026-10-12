import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db", async () => (await import("@/test/db")).createDbModule());
vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { attempts, mistakes } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { createTestPattern, createTestProblem, createTestUser, resetDb } from "@/test/db";
import { deleteMistakeAction, logMistakeAction } from "./actions";
import { parseMistakeFilters } from "./filters";
import { insertMistakeFor } from "./insert";
import { getPatternOptions, listMistakes } from "./queries";
import { getMistakeStats } from "./stats";

type Profile = Awaited<ReturnType<typeof createTestUser>>;

function signInAs(profile: Profile) {
  vi.mocked(getCurrentUser).mockResolvedValue({
    id: profile.userId,
    email: null,
    isAdmin: false,
    profile,
  });
}

async function createAttempt(userId: string, problemId: string, language: "cpp" | "python") {
  const [row] = await db
    .insert(attempts)
    .values({ userId, problemId, language, outcome: "failed" })
    .returning({ id: attempts.id });
  return row.id;
}

let alice: Profile;
let bob: Profile;

beforeEach(async () => {
  await resetDb(db);
  vi.clearAllMocks();
  alice = await createTestUser(db);
  bob = await createTestUser(db);
  signInAs(alice);
});

describe("logMistakeAction", () => {
  it("logs for the signed-in user and revalidates /mistakes", async () => {
    const pattern = await createTestPattern(db);
    const result = await logMistakeAction({
      category: "language_syntax",
      language: "python",
      patternId: pattern.id,
      note: "  forgot colon  ",
      // A client-supplied userId must be ignored.
      userId: bob.userId,
    });
    expect(result.ok).toBe(true);
    const rows = await db.select().from(mistakes);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      userId: alice.userId,
      category: "language_syntax",
      language: "python",
      patternId: pattern.id,
      note: "forgot colon",
      attemptId: null,
    });
    expect(revalidatePath).toHaveBeenCalledWith("/mistakes");
  });

  it("rejects invalid input without writing", async () => {
    expect((await logMistakeAction({ category: "nope" })).ok).toBe(false);
    expect((await logMistakeAction({ category: "other", language: "java" })).ok).toBe(false);
    expect((await logMistakeAction({ category: "other", note: "x".repeat(2001) })).ok).toBe(false);
    expect((await logMistakeAction(null)).ok).toBe(false);
    expect(await db.select().from(mistakes)).toHaveLength(0);
  });

  it("returns an error for an unknown pattern id", async () => {
    const result = await logMistakeAction({ category: "other", patternId: crypto.randomUUID() });
    expect(result.ok).toBe(false);
  });

  it("inherits the attempt's language and refuses other users' attempts", async () => {
    const problem = await createTestProblem(db);
    const mine = await createAttempt(alice.userId, problem.id, "cpp");
    const theirs = await createAttempt(bob.userId, problem.id, "python");

    const ok = await logMistakeAction({ category: "off_by_one", language: "python", attemptId: mine });
    expect(ok.ok).toBe(true);
    const [row] = await db.select().from(mistakes);
    expect(row).toMatchObject({ language: "cpp", attemptId: mine });

    const denied = await logMistakeAction({ category: "off_by_one", attemptId: theirs });
    expect(denied.ok).toBe(false);
    expect(await db.select().from(mistakes)).toHaveLength(1);
  });
});

describe("deleteMistakeAction", () => {
  it("deletes only the caller's own mistakes", async () => {
    const own = await insertMistakeFor(alice.userId, { category: "edge_case" });
    const other = await insertMistakeFor(bob.userId, { category: "edge_case" });

    const denied = await deleteMistakeAction(other.id);
    expect(denied).toEqual({ ok: false, error: "Mistake not found." });
    expect(await db.select().from(mistakes).where(eq(mistakes.id, other.id))).toHaveLength(1);

    const ok = await deleteMistakeAction(own.id);
    expect(ok).toEqual({ ok: true, id: own.id });
    expect(await db.select().from(mistakes).where(eq(mistakes.id, own.id))).toHaveLength(0);
    expect(revalidatePath).toHaveBeenCalledWith("/mistakes");
  });

  it("rejects malformed ids", async () => {
    expect((await deleteMistakeAction("not-a-uuid")).ok).toBe(false);
    expect((await deleteMistakeAction(42)).ok).toBe(false);
  });
});

describe("getMistakeStats", () => {
  it("aggregates only the given user's mistakes", async () => {
    const now = new Date("2026-10-14T12:00:00Z");
    const pattern = await createTestPattern(db, "sliding-window");
    const at = (iso: string) => new Date(iso);
    await db.insert(mistakes).values([
      { userId: alice.userId, category: "edge_case", language: "cpp", patternId: pattern.id, createdAt: at("2026-10-13T08:00:00Z") },
      { userId: alice.userId, category: "edge_case", language: "cpp", patternId: pattern.id, createdAt: at("2026-10-13T20:00:00Z") },
      { userId: alice.userId, category: "edge_case", language: "python", createdAt: at("2026-10-05T23:30:00Z") },
      { userId: alice.userId, category: "logic_error", createdAt: at("2026-08-01T00:00:00Z") },
      { userId: bob.userId, category: "other", createdAt: at("2026-10-13T08:00:00Z") },
    ]);

    const stats = await getMistakeStats(alice.userId, now);
    expect(stats.total).toBe(4);
    expect(stats.last30Days).toBe(3);
    expect(stats.byCategory[0]).toMatchObject({ category: "edge_case", total: 3, cpp: 2, python: 1, unspecified: 0 });
    expect(stats.byCategory.find((c) => c.category === "other")!.total).toBe(0);
    expect(stats.byPattern).toEqual([
      { patternId: pattern.id, slug: "sliding-window", name: "sliding-window", total: 2, cpp: 2, python: 0, python2: 0, unspecified: 0 },
    ]);
    expect(stats.topFailureModes.map((m) => m.category)).toEqual(["edge_case"]);
    // 2026-10-05 23:30 UTC is a Monday → previous week; both Oct 13 rows are this week.
    expect(stats.weekly[11]).toMatchObject({ weekStart: "2026-10-12", total: 2, cpp: 2 });
    expect(stats.weekly[10]).toMatchObject({ weekStart: "2026-10-05", total: 1, python: 1 });
    expect(stats.weekly[11].byPattern).toEqual({ [pattern.id]: 2 });
  });
});

describe("listMistakes", () => {
  it("filters server-side, joins problem/pattern, scopes by user and paginates newest first", async () => {
    const pattern = await createTestPattern(db, "two-pointers");
    const problem = await createTestProblem(db, "two-sum");
    const attemptId = await createAttempt(alice.userId, problem.id, "python");
    const base = new Date("2026-10-01T00:00:00Z").getTime();
    await db.insert(mistakes).values([
      { userId: alice.userId, category: "language_syntax", language: "python", attemptId, patternId: pattern.id, note: "newest", createdAt: new Date(base + 3000) },
      { userId: alice.userId, category: "edge_case", language: null, note: "middle", createdAt: new Date(base + 2000) },
      { userId: alice.userId, category: "edge_case", language: "cpp", note: "oldest", createdAt: new Date(base + 1000) },
      { userId: bob.userId, category: "edge_case", language: null, note: "bob", createdAt: new Date(base + 5000) },
    ]);

    const all = await listMistakes(alice.userId, parseMistakeFilters({}));
    expect(all.items.map((m) => m.note)).toEqual(["newest", "middle", "oldest"]);
    expect(all.items[0]).toMatchObject({
      category: "language_syntax",
      language: "python",
      pattern: { slug: "two-pointers", name: "two-pointers" },
      problem: { slug: "two-sum", title: "two-sum" },
    });
    expect(all.items[1]).toMatchObject({ pattern: null, problem: null });
    expect(all).toMatchObject({ page: 1, hasPrev: false, hasNext: false });

    const notes = async (params: Record<string, string>) =>
      (await listMistakes(alice.userId, parseMistakeFilters(params))).items.map((m) => m.note);
    expect(await notes({ category: "edge_case" })).toEqual(["middle", "oldest"]);
    expect(await notes({ language: "none" })).toEqual(["middle"]);
    expect(await notes({ language: "cpp" })).toEqual(["oldest"]);
    expect(await notes({ pattern: "two-pointers" })).toEqual(["newest"]);
    expect(await notes({ category: "edge_case", language: "python" })).toEqual([]);

    const p1 = await listMistakes(alice.userId, parseMistakeFilters({}), 2);
    expect(p1.items.map((m) => m.note)).toEqual(["newest", "middle"]);
    expect(p1.hasNext).toBe(true);
    const p2 = await listMistakes(alice.userId, parseMistakeFilters({ page: "2" }), 2);
    expect(p2.items.map((m) => m.note)).toEqual(["oldest"]);
    expect(p2).toMatchObject({ hasPrev: true, hasNext: false });
  });

  it("lists pattern options", async () => {
    await createTestPattern(db, "b-pattern");
    await createTestPattern(db, "a-pattern");
    const options = await getPatternOptions();
    expect(options.map((o) => o.slug)).toEqual(["a-pattern", "b-pattern"]);
  });
});
