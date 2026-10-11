import { describe, expect, it } from "vitest";

import {
  clampProblemSeconds,
  elapsedMockSeconds,
  formatGuessNote,
  guessMatches,
  mockConfigSchema,
  mockDurationMinutes,
  mockScore,
  NOT_SURE,
  parseGuessNote,
  remainingSeconds,
  selectMockProblems,
  slotDifficulties,
  upsertResult,
  type SelectionCandidate,
} from "./core";

/** Deterministic LCG in [0, 1). */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const pool = (spec: Record<"easy" | "medium" | "hard", number>): SelectionCandidate[] =>
  (Object.entries(spec) as [SelectionCandidate["difficulty"], number][]).flatMap(([difficulty, n]) =>
    Array.from({ length: n }, (_, i) => ({ id: `${difficulty}-${i}`, difficulty })),
  );

describe("slotDifficulties", () => {
  it("maps each mix to ordered slots", () => {
    expect(slotDifficulties("any", 2)).toEqual([null, null]);
    expect(slotDifficulties("medium", 3)).toEqual(["medium", "medium", "medium"]);
    expect(slotDifficulties("easy_medium", 2)).toEqual(["easy", "medium"]);
    expect(slotDifficulties("easy_medium", 3)).toEqual(["easy", "medium", "medium"]);
    expect(slotDifficulties("medium_hard", 2)).toEqual(["medium", "hard"]);
    expect(slotDifficulties("medium_hard", 3)).toEqual(["medium", "medium", "hard"]);
  });
});

describe("selectMockProblems", () => {
  it("honours the difficulty mix when enough problems exist", () => {
    const candidates = pool({ easy: 5, medium: 5, hard: 5 });
    for (let seed = 1; seed < 20; seed++) {
      const r = selectMockProblems(candidates, { count: 3, mix: "medium_hard" }, seeded(seed));
      expect(r.slots.map((s) => s.chosen)).toEqual(["medium", "medium", "hard"]);
      expect(new Set(r.problemIds).size).toBe(3);
      expect(r.shortfall).toBe(0);
      expect(r.substitutions).toBe(0);
    }
  });

  it("is random but reproducible with an injected RNG", () => {
    const candidates = pool({ easy: 0, medium: 10, hard: 0 });
    const a = selectMockProblems(candidates, { count: 2, mix: "medium" }, seeded(1));
    const b = selectMockProblems(candidates, { count: 2, mix: "medium" }, seeded(1));
    expect(a.problemIds).toEqual(b.problemIds);
    const seen = new Set<string>();
    for (let seed = 1; seed < 30; seed++) {
      selectMockProblems(candidates, { count: 2, mix: "medium" }, seeded(seed)).problemIds.forEach((id) => seen.add(id));
    }
    expect(seen.size).toBeGreaterThan(4);
  });

  it("falls back to the nearest difficulty (easier on ties)", () => {
    // No hard problems: the hard slot takes a medium.
    const r1 = selectMockProblems(pool({ easy: 2, medium: 2, hard: 0 }), { count: 2, mix: "medium_hard" }, seeded(3));
    expect(r1.slots.map((s) => s.chosen)).toEqual(["medium", "medium"]);
    expect(r1.substitutions).toBe(1);
    // No mediums: medium slots prefer easy over hard.
    const r2 = selectMockProblems(pool({ easy: 1, medium: 0, hard: 2 }), { count: 2, mix: "medium" }, seeded(3));
    expect(r2.slots.map((s) => s.chosen)).toEqual(["easy", "hard"]);
    expect(r2.substitutions).toBe(2);
    // No easy: the easy slot takes the medium; then hard.
    const r3 = selectMockProblems(pool({ easy: 0, medium: 1, hard: 1 }), { count: 2, mix: "easy_medium" }, seeded(3));
    expect(r3.slots.map((s) => s.chosen)).toEqual(["medium", "hard"]);
  });

  it("reports a shortfall when there are fewer candidates than slots", () => {
    const r = selectMockProblems(pool({ easy: 0, medium: 1, hard: 0 }), { count: 3, mix: "any" }, seeded(1));
    expect(r.problemIds).toEqual(["medium-0"]);
    expect(r.shortfall).toBe(2);
    const empty = selectMockProblems([], { count: 2, mix: "any" });
    expect(empty).toEqual({ problemIds: [], slots: [], shortfall: 2, substitutions: 0 });
  });

  it("ignores duplicate candidates", () => {
    const dup: SelectionCandidate[] = [
      { id: "a", difficulty: "easy" },
      { id: "a", difficulty: "easy" },
    ];
    expect(selectMockProblems(dup, { count: 2, mix: "any" }).problemIds).toEqual(["a"]);
  });
});

describe("config schema", () => {
  it("accepts valid configs and rejects others", () => {
    const ok = { language: "python", problemCount: 2, mix: "any", timeLimitMinutes: 75, source: "mix" };
    expect(mockConfigSchema.parse(ok)).toEqual(ok);
    expect(mockConfigSchema.safeParse({ ...ok, problemCount: 4 }).success).toBe(false);
    expect(mockConfigSchema.safeParse({ ...ok, timeLimitMinutes: 30 }).success).toBe(false);
    expect(mockConfigSchema.safeParse({ ...ok, language: "java" }).success).toBe(false);
    expect(mockConfigSchema.safeParse({ ...ok, userId: "x" }).success).toBe(false);
  });
});

describe("scoring and time helpers", () => {
  const start = new Date("2026-05-01T10:00:00Z");
  const at = (min: number) => new Date(start.getTime() + min * 60_000);

  it("scores solved_clean and solved_hints only", () => {
    const results = [
      { problemId: "a", outcome: "solved_clean" as const },
      { problemId: "b", outcome: "solved_hints" as const },
      { problemId: "c", outcome: "read_solution" as const },
      { problemId: "zzz", outcome: "solved_clean" as const },
    ];
    expect(mockScore(["a", "b", "c", "d"], results)).toEqual({ solved: 2, total: 4 });
    expect(mockScore(["a"], [])).toEqual({ solved: 0, total: 1 });
  });

  it("computes remaining/elapsed/duration with caps", () => {
    expect(remainingSeconds(start, 75, at(0))).toBe(75 * 60);
    expect(remainingSeconds(start, 75, at(70))).toBe(300);
    expect(remainingSeconds(start, 75, at(90))).toBe(0);
    expect(elapsedMockSeconds(start, at(30), 75)).toBe(1800);
    expect(elapsedMockSeconds(start, at(200), 75)).toBe(4500);
    expect(mockDurationMinutes(start, at(0.1), 60)).toBe(1);
    expect(mockDurationMinutes(start, at(42.4), 60)).toBe(42);
    expect(mockDurationMinutes(start, at(500), 60)).toBe(60);
    expect(clampProblemSeconds(-5, 45)).toBe(0);
    expect(clampProblemSeconds(Number.NaN, 45)).toBe(0);
    expect(clampProblemSeconds(10_000, 45)).toBe(55 * 60);
    expect(clampProblemSeconds(61.6, 45)).toBe(62);
  });

  it("upserts results in problem order", () => {
    const r = upsertResult(["a", "b"], [{ problemId: "b", outcome: "failed" }], { problemId: "a", outcome: "solved_clean" });
    expect(r.map((x) => x.problemId)).toEqual(["a", "b"]);
    const replaced = upsertResult(["a", "b"], r, { problemId: "b", outcome: "solved_hints" });
    expect(replaced[1].outcome).toBe("solved_hints");
    expect(replaced).toHaveLength(2);
  });

  it("round-trips the debrief guess note", () => {
    expect(parseGuessNote(formatGuessNote("Two Pointers"))).toBe("Two Pointers");
    expect(parseGuessNote(formatGuessNote(null))).toBe(NOT_SURE);
    expect(parseGuessNote(null)).toBeNull();
    expect(parseGuessNote("something else")).toBeNull();
    expect(guessMatches("two pointers", ["Two Pointers"])).toBe(true);
    expect(guessMatches("Sliding Window", ["Two Pointers"])).toBe(false);
    expect(guessMatches(NOT_SURE, ["Two Pointers"])).toBeNull();
    expect(guessMatches(null, ["Two Pointers"])).toBeNull();
  });
});
