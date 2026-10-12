import { describe, expect, it } from "vitest";
import {
  aggregateMistakes,
  recentWindowStart,
  startOfUtcWeek,
  weeklyWindowStart,
  type MistakeStatRow,
} from "./stats-core";

// Wednesday, mid-day UTC.
const NOW = new Date("2026-10-14T12:00:00Z");

function row(overrides: Partial<Omit<MistakeStatRow, "createdAt">> & { createdAt: Date | string }): MistakeStatRow {
  const { createdAt, ...rest } = overrides;
  return {
    category: "off_by_one",
    language: null,
    patternId: null,
    patternSlug: null,
    patternName: null,
    ...rest,
    createdAt: typeof createdAt === "string" ? new Date(createdAt) : createdAt,
  };
}

describe("week helpers", () => {
  it("starts weeks on Monday 00:00 UTC", () => {
    expect(startOfUtcWeek(new Date("2026-10-14T12:00:00Z")).toISOString()).toBe("2026-10-12T00:00:00.000Z");
    expect(startOfUtcWeek(new Date("2026-10-12T00:00:00Z")).toISOString()).toBe("2026-10-12T00:00:00.000Z");
    // Sunday late evening belongs to the previous Monday's week.
    expect(startOfUtcWeek(new Date("2026-10-18T23:59:59Z")).toISOString()).toBe("2026-10-12T00:00:00.000Z");
    expect(startOfUtcWeek(new Date("2026-10-11T23:59:59Z")).toISOString()).toBe("2026-10-05T00:00:00.000Z");
  });

  it("spans 12 weeks and a 30-calendar-day window", () => {
    expect(weeklyWindowStart(NOW).toISOString()).toBe("2026-07-27T00:00:00.000Z");
    expect(recentWindowStart(NOW).toISOString()).toBe("2026-09-15T00:00:00.000Z");
  });
});

describe("aggregateMistakes", () => {
  it("returns zeroed, complete structures for no rows", () => {
    const s = aggregateMistakes([], NOW);
    expect(s.total).toBe(0);
    expect(s.last30Days).toBe(0);
    expect(s.byCategory).toHaveLength(8);
    expect(s.byCategory.every((c) => c.total === 0)).toBe(true);
    expect(s.byCategory.map((c) => c.category)[0]).toBe("off_by_one");
    expect(s.byPattern).toEqual([]);
    expect(s.topFailureModes).toEqual([]);
    expect(s.weekly).toHaveLength(12);
    expect(s.weekly[0].weekStart).toBe("2026-07-27");
    expect(s.weekly[11].weekStart).toBe("2026-10-12");
    expect(s.weekly[11].byCategory.edge_case).toBe(0);
  });

  it("buckets rows into Monday-based weeks and drops ones outside the 12 weeks", () => {
    const s = aggregateMistakes(
      [
        row({ createdAt: "2026-10-12T00:00:00Z" }), // this week (Monday)
        row({ createdAt: "2026-10-11T23:59:59Z" }), // previous week (Sunday)
        row({ createdAt: "2026-07-27T00:00:00Z" }), // oldest week
        row({ createdAt: "2026-07-26T23:59:59Z" }), // just before the window
      ],
      NOW,
    );
    expect(s.total).toBe(4);
    expect(s.weekly[11].total).toBe(1);
    expect(s.weekly[10].total).toBe(1);
    expect(s.weekly[0].total).toBe(1);
    expect(s.weekly.reduce((n, w) => n + w.total, 0)).toBe(3);
  });

  it("counts the last 30 calendar days (UTC) inclusive of today", () => {
    const s = aggregateMistakes(
      [
        row({ createdAt: "2026-09-15T00:00:00Z" }), // first day of the window
        row({ createdAt: "2026-09-14T23:59:59Z" }), // the day before
        row({ createdAt: "2026-10-14T11:59:00Z" }), // today
      ],
      NOW,
    );
    expect(s.last30Days).toBe(2);
    expect(s.total).toBe(3);
  });

  it("ignores future rows for windows but counts them in totals", () => {
    const s = aggregateMistakes([row({ createdAt: "2026-10-15T00:00:00Z" })], NOW);
    expect(s.total).toBe(1);
    expect(s.last30Days).toBe(0);
    expect(s.weekly[11].total).toBe(0);
  });

  it("splits by language (null = unspecified) and honours grouped counts", () => {
    const s = aggregateMistakes(
      [
        row({ category: "language_syntax", language: "cpp", createdAt: "2026-10-13T10:00:00Z", count: 2 }),
        row({ category: "language_syntax", language: "python", createdAt: "2026-10-13T10:00:00Z" }),
        row({ category: "language_syntax", language: null, createdAt: "2026-10-01T10:00:00Z", count: 3 }),
        row({ category: "edge_case", language: "python", createdAt: "2026-10-01T10:00:00Z", count: 0 }),
      ],
      NOW,
    );
    const syntax = s.byCategory.find((c) => c.category === "language_syntax")!;
    expect(syntax).toMatchObject({ total: 6, cpp: 2, python: 1, unspecified: 3, label: "Language syntax" });
    expect(s.byCategory[0].category).toBe("language_syntax");
    expect(s.weekly[11]).toMatchObject({ total: 3, cpp: 2, python: 1, unspecified: 0 });
    expect(s.weekly[11].byCategory.language_syntax).toBe(3);
    expect(s.byCategory.find((c) => c.category === "edge_case")!.total).toBe(0);
  });

  it("aggregates patterns by id with names, split and weekly counts", () => {
    const p1 = { patternId: "p1", patternSlug: "two-pointers", patternName: "Two Pointers" };
    const p2 = { patternId: "p2", patternSlug: "bfs", patternName: "BFS" };
    const s = aggregateMistakes(
      [
        row({ ...p1, language: "cpp", createdAt: "2026-10-13T00:00:00Z" }),
        row({ ...p1, language: "python", createdAt: "2026-10-01T00:00:00Z" }),
        row({ ...p2, language: "cpp", createdAt: "2026-10-13T00:00:00Z" }),
        row({ createdAt: "2026-10-13T00:00:00Z" }), // no pattern
      ],
      NOW,
    );
    expect(s.byPattern).toEqual([
      { patternId: "p1", slug: "two-pointers", name: "Two Pointers", total: 2, cpp: 1, python: 1, python2: 0, unspecified: 0 },
      { patternId: "p2", slug: "bfs", name: "BFS", total: 1, cpp: 1, python: 0, python2: 0, unspecified: 0 },
    ]);
    expect(s.weekly[11].byPattern).toEqual({ p1: 1, p2: 1 });
    expect(s.weekly[11].total).toBe(3);
  });

  it("sorts pattern ties by name", () => {
    const s = aggregateMistakes(
      [
        row({ patternId: "z", patternSlug: "z", patternName: "Zeta", createdAt: "2026-10-13T00:00:00Z" }),
        row({ patternId: "a", patternSlug: "a", patternName: "Alpha", createdAt: "2026-10-13T00:00:00Z" }),
      ],
      NOW,
    );
    expect(s.byPattern.map((p) => p.name)).toEqual(["Alpha", "Zeta"]);
  });

  it("picks the top 3 failure modes of the last 30 days with a deterministic tie-break", () => {
    const recent = "2026-10-10T00:00:00Z";
    const s = aggregateMistakes(
      [
        // Old mistakes don't count towards failure modes, however many.
        row({ category: "other", createdAt: "2026-08-01T00:00:00Z", count: 50 }),
        row({ category: "logic_error", createdAt: recent, count: 2 }),
        row({ category: "edge_case", createdAt: recent, count: 2, language: "python" }),
        row({ category: "missed_signal", createdAt: recent, count: 2, language: "cpp" }),
        row({ category: "wrong_pattern", createdAt: recent, count: 5 }),
        row({ category: "off_by_one", createdAt: recent, count: 1 }),
      ],
      NOW,
    );
    // wrong_pattern (5) first; then the three 2s ordered by category order:
    // missed_signal < edge_case < logic_error → logic_error is cut.
    expect(s.topFailureModes.map((m) => m.category)).toEqual(["wrong_pattern", "missed_signal", "edge_case"]);
    expect(s.topFailureModes[1]).toMatchObject({ total: 2, cpp: 2, python: 0, unspecified: 0 });
    expect(s.topFailureModes[2]).toMatchObject({ total: 2, cpp: 0, python: 2 });
    expect(s.last30Days).toBe(12);
    // Same result regardless of input order.
    const reversed = aggregateMistakes(
      [
        row({ category: "off_by_one", createdAt: recent, count: 1 }),
        row({ category: "wrong_pattern", createdAt: recent, count: 5 }),
        row({ category: "missed_signal", createdAt: recent, count: 2, language: "cpp" }),
        row({ category: "edge_case", createdAt: recent, count: 2, language: "python" }),
        row({ category: "logic_error", createdAt: recent, count: 2 }),
      ],
      NOW,
    );
    expect(reversed.topFailureModes.map((m) => m.category)).toEqual(s.topFailureModes.map((m) => m.category));
  });

  it("returns fewer than 3 failure modes when fewer categories occurred", () => {
    const s = aggregateMistakes([row({ category: "edge_case", createdAt: "2026-10-13T00:00:00Z" })], NOW);
    expect(s.topFailureModes).toHaveLength(1);
    expect(s.topFailureModes[0]).toMatchObject({ category: "edge_case", label: "Edge case", total: 1 });
  });
});
