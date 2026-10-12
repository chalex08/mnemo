import { describe, expect, it } from "vitest";
import {
  buildMastery,
  MASTERED_THRESHOLD,
  MASTERY_WEIGHTS,
  masteryLevel,
  masteryScore,
  OUTCOME_SCORES,
  problemComponent,
  RECOGNITION_MIN_ATTEMPTS,
  RECOGNITION_WINDOW,
  recognitionComponent,
  STABILITY_TARGET_DAYS,
  templateComponent,
  weakestPatterns,
  countMastered,
  type MasterySignals,
  type PatternMastery,
} from "./core";

describe("constants", () => {
  it("match the documented formula", () => {
    expect(MASTERY_WEIGHTS).toEqual({ template: 0.4, problems: 0.4, recognition: 0.2 });
    expect(STABILITY_TARGET_DAYS).toBe(21);
    expect(OUTCOME_SCORES).toEqual({ solved_clean: 1, solved_hints: 0.6, read_solution: 0.2, failed: 0 });
    expect(RECOGNITION_WINDOW).toBe(20);
    expect(RECOGNITION_MIN_ATTEMPTS).toBe(5);
    expect(MASTERED_THRESHOLD).toBe(80);
  });
});

describe("templateComponent", () => {
  it("is 0 without a card or for new cards", () => {
    expect(templateComponent(undefined)).toBe(0);
    expect(templateComponent(null)).toBe(0);
    expect(templateComponent({ state: 0, stability: 50, scheduledDays: 0 })).toBe(0);
  });

  it("scales stability up to 21 days", () => {
    expect(templateComponent({ state: 1, stability: 2.1, scheduledDays: 0 })).toBeCloseTo(0.1);
    expect(templateComponent({ state: 2, stability: 10.5, scheduledDays: 0 })).toBeCloseTo(0.5);
    expect(templateComponent({ state: 2, stability: 21, scheduledDays: 0 })).toBe(1);
    expect(templateComponent({ state: 2, stability: 300, scheduledDays: 0 })).toBe(1);
    expect(templateComponent({ state: 2, stability: -1, scheduledDays: 0 })).toBe(0);
  });

  it("is 1 for a mature card (Review state, interval >= 21 days)", () => {
    expect(templateComponent({ state: 2, stability: 15, scheduledDays: 21 })).toBe(1);
    expect(templateComponent({ state: 2, stability: 15, scheduledDays: 20 })).toBeCloseTo(15 / 21);
  });

  it("halves while relearning", () => {
    expect(templateComponent({ state: 3, stability: 10.5, scheduledDays: 0 })).toBeCloseTo(0.25);
    expect(templateComponent({ state: 3, stability: 100, scheduledDays: 0 })).toBe(0.5);
  });
});

describe("problemComponent", () => {
  it("is 0 when no problems are linked", () => {
    expect(problemComponent(["solved_clean"], 0)).toBe(0);
    expect(problemComponent([], 0)).toBe(0);
  });

  it("uses min(3, linked) as target", () => {
    expect(problemComponent(["solved_clean"], 1)).toBe(1);
    expect(problemComponent(["solved_clean"], 2)).toBe(0.5);
    expect(problemComponent(["solved_clean"], 10)).toBeCloseTo(1 / 3);
    expect(problemComponent(["solved_clean", "solved_hints", "read_solution", "failed"], 10)).toBeCloseTo(0.6);
    expect(problemComponent(["solved_clean", "solved_clean", "solved_clean", "solved_clean"], 10)).toBe(1);
  });
});

describe("recognitionComponent", () => {
  it("requires five correct answers for full credit", () => {
    expect(recognitionComponent(0, 0)).toBe(0);
    expect(recognitionComponent(0, 4)).toBe(0);
    expect(recognitionComponent(1, 1)).toBeCloseTo(0.2);
    expect(recognitionComponent(4, 4)).toBeCloseTo(0.8);
    expect(recognitionComponent(5, 5)).toBe(1);
    expect(recognitionComponent(15, 20)).toBeCloseTo(0.75);
  });
});

describe("masteryScore / masteryLevel", () => {
  it("weights components and rounds", () => {
    expect(masteryScore({ template: 1, problems: 1, recognition: 1 })).toBe(100);
    expect(masteryScore({ template: 0.5, problems: 0, recognition: 0 })).toBe(20);
    expect(masteryScore({ template: 0, problems: 0, recognition: 0.2 })).toBe(4);
    expect(masteryScore({ template: 0.123, problems: 0.456, recognition: 0.789 })).toBe(Math.round(100 * (0.0492 + 0.1824 + 0.1578)));
  });

  it("buckets scores", () => {
    expect(masteryLevel(0)).toBe(0);
    expect(masteryLevel(1)).toBe(1);
    expect(masteryLevel(24)).toBe(1);
    expect(masteryLevel(25)).toBe(2);
    expect(masteryLevel(49)).toBe(2);
    expect(masteryLevel(50)).toBe(3);
    expect(masteryLevel(79)).toBe(3);
    expect(masteryLevel(80)).toBe(4);
    expect(masteryLevel(100)).toBe(4);
  });
});

const P = (id: string, orderIndex: number, slug = id) => ({ id, slug, name: slug.toUpperCase(), category: "c", orderIndex });

function signals(over: Partial<MasterySignals> = {}): MasterySignals {
  return { patterns: [], templateCards: [], latestAttempts: [], linkedProblemCounts: [], recognition: [], ...over };
}

describe("buildMastery", () => {
  it("returns all views, sorted by orderIndex then slug, zeroed when nothing is started", () => {
    const m = buildMastery(signals({ patterns: [P("b", 2), P("z", 1, "zeta"), P("a", 1, "alpha")] }));
    for (const view of ["cpp", "python", "combined"] as const) {
      expect(m[view].map((p) => p.slug)).toEqual(["alpha", "zeta", "b"]);
      for (const p of m[view]) {
        expect(p).toMatchObject({ score: 0, level: 0, mastered: false, started: false });
        expect(p.components).toEqual({ template: 0, problems: 0, recognition: 0 });
      }
    }
    expect(m.cpp[0]).toMatchObject({ patternId: "a", name: "ALPHA", category: "c", orderIndex: 1 });
  });

  it("computes per-language and combined scores", () => {
    const m = buildMastery(
      signals({
        patterns: [P("p", 0)],
        templateCards: [
          { patternId: "p", language: "cpp", state: 2, stability: 21, scheduledDays: 21 },
          { patternId: "p", language: "python", state: 3, stability: 10.5, scheduledDays: 0 },
        ],
        latestAttempts: [
          { patternId: "p", problemId: "x", language: "cpp", outcome: "solved_clean" },
          { patternId: "p", problemId: "y", language: "cpp", outcome: "solved_hints" },
          { patternId: "p", problemId: "y", language: "cpp", outcome: "failed" }, // duplicate ignored
          { patternId: "p", problemId: "x", language: "python", outcome: "read_solution" },
        ],
        linkedProblemCounts: [{ patternId: "p", count: 4 }],
        recognition: [{ patternId: "p", attempts: 6, correct: 3 }],
      }),
    );
    const cpp = m.cpp[0];
    expect(cpp.components.template).toBe(1);
    expect(cpp.components.problems).toBeCloseTo(1.6 / 3);
    expect(cpp.components.recognition).toBeCloseTo(0.5);
    expect(cpp.score).toBe(Math.round(100 * (0.4 + 0.4 * (1.6 / 3) + 0.1)));
    expect(cpp.level).toBe(3);
    expect(cpp.started).toBe(true);

    const py = m.python[0];
    expect(py.components.template).toBeCloseTo(0.25);
    expect(py.components.problems).toBeCloseTo(0.2 / 3);
    expect(py.score).toBe(Math.round(100 * (0.1 + 0.4 * (0.2 / 3) + 0.1)));

    // Combined = the better language.
    expect(m.combined[0]).toEqual(cpp);
  });

  it("marks mastered at >= 80", () => {
    const m = buildMastery(
      signals({
        patterns: [P("p", 0)],
        templateCards: [{ patternId: "p", language: "cpp", state: 2, stability: 30, scheduledDays: 0 }],
        latestAttempts: [{ patternId: "p", problemId: "x", language: "cpp", outcome: "solved_clean" }],
        linkedProblemCounts: [{ patternId: "p", count: 1 }],
      }),
    );
    expect(m.cpp[0]).toMatchObject({ score: 80, level: 4, mastered: true });
    expect(m.python[0]).toMatchObject({ score: 0, level: 0, mastered: false, started: false });
    // Combined is the better language, so a C++-only master counts as mastered.
    expect(m.combined[0]).toMatchObject({ score: 80, level: 4, mastered: true, started: true });
  });

  it("tracks started per view; recognition counts for every view", () => {
    const m = buildMastery(
      signals({
        patterns: [P("new-card", 0), P("recog", 1), P("py-attempt", 2)],
        templateCards: [{ patternId: "new-card", language: "cpp", state: 0, stability: 0, scheduledDays: 0 }],
        latestAttempts: [{ patternId: "py-attempt", problemId: "x", language: "python", outcome: "failed" }],
        linkedProblemCounts: [{ patternId: "py-attempt", count: 1 }],
        recognition: [{ patternId: "recog", attempts: 2, correct: 0 }],
      }),
    );
    expect(m.cpp.map((p) => p.started)).toEqual([false, true, false]);
    expect(m.python.map((p) => p.started)).toEqual([false, true, true]);
    expect(m.combined.map((p) => p.started)).toEqual([false, true, true]);
    // Started but scoring zero is still level 0.
    expect(m.python[2]).toMatchObject({ score: 0, level: 0 });
  });

  it("ignores signals for unknown patterns", () => {
    const m = buildMastery(
      signals({
        patterns: [P("p", 0)],
        templateCards: [{ patternId: "other", language: "cpp", state: 2, stability: 30, scheduledDays: 0 }],
      }),
    );
    expect(m.cpp).toHaveLength(1);
    expect(m.cpp[0].score).toBe(0);
  });
});

describe("weakestPatterns", () => {
  const pm = (slug: string, score: number, orderIndex: number): PatternMastery => ({
    patternId: slug,
    slug,
    name: slug,
    category: "c",
    orderIndex,
    score,
    level: masteryLevel(score),
    mastered: score >= MASTERED_THRESHOLD,
    components: { template: 0, problems: 0, recognition: 0 },
    started: score > 0,
  });

  it("returns the lowest non-mastered scores, ties by orderIndex", () => {
    const list = [pm("a", 50, 0), pm("b", 10, 3), pm("c", 10, 1), pm("d", 90, 2), pm("e", 0, 5), pm("f", 79, 4)];
    expect(weakestPatterns(list).map((p) => p.slug)).toEqual(["e", "c", "b", "a", "f"]);
    expect(weakestPatterns(list, 2).map((p) => p.slug)).toEqual(["e", "c"]);
    expect(weakestPatterns(list, 0)).toEqual([]);
    // Input is not mutated.
    expect(list.map((p) => p.slug)).toEqual(["a", "b", "c", "d", "e", "f"]);
  });

  it("returns nothing when everything is mastered", () => {
    expect(weakestPatterns([pm("a", 80, 0), pm("b", 100, 1)])).toEqual([]);
  });
});

describe("combined view", () => {
  it("takes the better language, preferring C++ on a tie, and is started if either is", () => {
    const m = buildMastery(
      signals({
        patterns: [P("py-better", 0), P("tie", 1)],
        latestAttempts: [
          { patternId: "py-better", problemId: "x", language: "python", outcome: "solved_clean" },
          { patternId: "py-better", problemId: "y", language: "cpp", outcome: "failed" },
        ],
        linkedProblemCounts: [{ patternId: "py-better", count: 1 }],
        recognition: [{ patternId: "tie", attempts: 5, correct: 5 }],
      }),
    );
    expect(m.combined[0]).toEqual(m.python[0]);
    expect(m.combined[0].started).toBe(true);
    expect(m.combined[1]).toEqual(m.cpp[1]);
  });

  it("countMastered counts mastered patterns in a list", () => {
    const m = buildMastery(
      signals({
        patterns: [P("a", 0), P("b", 1)],
        templateCards: [{ patternId: "a", language: "python", state: 2, stability: 30, scheduledDays: 30 }],
        latestAttempts: [{ patternId: "a", problemId: "x", language: "python", outcome: "solved_clean" }],
        linkedProblemCounts: [{ patternId: "a", count: 1 }],
      }),
    );
    expect(countMastered(m.python)).toBe(1);
    expect(countMastered(m.cpp)).toBe(0);
    expect(countMastered(m.combined)).toBe(1);
  });
});
