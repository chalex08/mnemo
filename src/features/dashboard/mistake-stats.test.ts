import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db", async () => (await import("@/test/db")).createDbModule());

import { db } from "@/db";
import { mistakeCategoryEnum, mistakes } from "@/db/schema";
import { createTestPattern, createTestUser, resetDb } from "@/test/db";
import { getMistakeStats } from "./mistake-stats";

const NOW = new Date("2026-10-12T12:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);

beforeEach(async () => {
  await resetDb(db);
});

describe("getMistakeStats", () => {
  it("returns zeros with every category for a user without mistakes", async () => {
    const u = await createTestUser(db);
    const s = await getMistakeStats(u.userId, { now: NOW });
    expect(s.total).toBe(0);
    expect(s.last30Days).toBe(0);
    expect(s.topPatterns).toEqual([]);
    expect(Object.keys(s.byCategory).sort()).toEqual([...mistakeCategoryEnum.enumValues].sort());
    expect(Object.values(s.byCategory).every((n) => n === 0)).toBe(true);
  });

  it("groups by category, counts recent ones, ranks patterns and filters by language", async () => {
    const u = await createTestUser(db);
    const other = await createTestUser(db);
    const [a, b, c, d] = [
      await createTestPattern(db, "a"),
      await createTestPattern(db, "b"),
      await createTestPattern(db, "c"),
      await createTestPattern(db, "d"),
    ];
    const uid = u.userId;
    await db.insert(mistakes).values([
      { userId: uid, category: "off_by_one", patternId: a.id, language: "cpp", createdAt: daysAgo(1) },
      { userId: uid, category: "off_by_one", patternId: a.id, language: "cpp", createdAt: daysAgo(40) },
      { userId: uid, category: "off_by_one", patternId: a.id, language: "python", createdAt: daysAgo(2) },
      { userId: uid, category: "edge_case", patternId: b.id, language: null, createdAt: daysAgo(3) },
      { userId: uid, category: "edge_case", patternId: b.id, language: "python", createdAt: daysAgo(50) },
      { userId: uid, category: "language_syntax", patternId: c.id, language: "python", createdAt: daysAgo(5) },
      { userId: uid, category: "other", patternId: d.id, language: "cpp", createdAt: daysAgo(5) },
      { userId: uid, category: "logic_error", patternId: null, language: "cpp", createdAt: daysAgo(5) },
      { userId: other.userId, category: "wrong_pattern", patternId: d.id, language: "cpp", createdAt: daysAgo(1) },
      { userId: other.userId, category: "wrong_pattern", patternId: d.id, language: "cpp", createdAt: daysAgo(1) },
    ]);

    const all = await getMistakeStats(uid, { now: NOW });
    expect(all.total).toBe(8);
    expect(all.last30Days).toBe(6);
    expect(all.byCategory).toMatchObject({
      off_by_one: 3,
      edge_case: 2,
      language_syntax: 1,
      other: 1,
      logic_error: 1,
      wrong_pattern: 0,
      missed_signal: 0,
      brute_force_tle: 0,
    });
    // a: 3, b: 2, then c/d tie at 1 -> slug order.
    expect(all.topPatterns).toEqual([
      { patternId: a.id, slug: "a", name: "a", count: 3 },
      { patternId: b.id, slug: "b", name: "b", count: 2 },
      { patternId: c.id, slug: "c", name: "c", count: 1 },
    ]);

    const cpp = await getMistakeStats(uid, { language: "cpp", now: NOW });
    // cpp rows + the language-neutral edge_case row.
    expect(cpp.total).toBe(5);
    expect(cpp.last30Days).toBe(4);
    expect(cpp.byCategory.language_syntax).toBe(0);
    expect(cpp.byCategory.edge_case).toBe(1);
    expect(cpp.topPatterns.map((p) => [p.slug, p.count])).toEqual([
      ["a", 2],
      ["b", 1],
      ["d", 1],
    ]);

    const py = await getMistakeStats(uid, { language: "python" });
    expect(py.total).toBe(4);
  });
});
