import { describe, expect, it } from "vitest";
import {
  MASTERY_THRESHOLD,
  countMastered,
  languageScore,
  masteredByThemNotMe,
  scorePattern,
  type MasteryInputs,
  type PatternMastery,
} from "./mastery-core";

const inputs = (over: Partial<MasteryInputs> = {}): MasteryInputs => ({
  templateStability: {},
  solved: {},
  problemCount: 5,
  templateMasteredEvent: {},
  patternMasteredEvent: false,
  ...over,
});

const meta = (id: string) => ({ patternId: id, slug: id, name: id, category: "test" });

describe("languageScore", () => {
  it("is 0 with no activity", () => {
    expect(languageScore(inputs(), "cpp")).toBe(0);
  });

  it("averages template stability and solved problems", () => {
    // template 10.5/21 = 0.5, problems 3/3 = 1 → 0.75
    expect(languageScore(inputs({ templateStability: { cpp: 10.5 }, solved: { cpp: 3 } }), "cpp")).toBe(0.75);
    // the other language is independent
    expect(languageScore(inputs({ templateStability: { cpp: 10.5 }, solved: { cpp: 3 } }), "python")).toBe(0);
  });

  it("caps each half at 1", () => {
    expect(languageScore(inputs({ templateStability: { python: 100 }, solved: { python: 10 } }), "python")).toBe(1);
  });

  it("needs only as many problems as the pattern has (when fewer than 3)", () => {
    expect(languageScore(inputs({ problemCount: 2, solved: { cpp: 2 } }), "cpp")).toBe(0.5);
    expect(languageScore(inputs({ problemCount: 2, solved: { cpp: 1 } }), "cpp")).toBe(0.25);
  });

  it("uses the template alone for zero-problem patterns", () => {
    expect(languageScore(inputs({ problemCount: 0, templateStability: { cpp: 21 } }), "cpp")).toBe(1);
    expect(languageScore(inputs({ problemCount: 0, templateStability: { cpp: 7 } }), "cpp")).toBe(0.33);
  });

  it("treats a template_mastered event as a full template score", () => {
    expect(languageScore(inputs({ templateMasteredEvent: { cpp: true }, templateStability: { cpp: 1 } }), "cpp")).toBe(0.5);
    expect(languageScore(inputs({ problemCount: 0, templateMasteredEvent: { python: true } }), "python")).toBe(1);
  });
});

describe("scorePattern", () => {
  it("masters a language at the threshold and combines with the better language", () => {
    const m = scorePattern(meta("p"), inputs({ templateStability: { cpp: 21, python: 7 }, solved: { cpp: 2, python: 3 } }));
    // cpp: (1 + 2/3)/2 = 0.83; python: (0.33 + 1)/2 = 0.67
    expect(m.cpp).toBe(0.83);
    expect(m.python).toBe(0.67);
    expect(m.combined).toBe(0.83);
    expect(m.mastered).toEqual({ cpp: true, python: false, combined: true });
    expect(m).toMatchObject(meta("p"));
  });

  it("does not master below the threshold", () => {
    const m = scorePattern(meta("p"), inputs({ templateStability: { cpp: 7 }, solved: { cpp: 3 } }));
    expect(m.cpp).toBeLessThan(MASTERY_THRESHOLD);
    expect(m.mastered).toEqual({ cpp: false, python: false, combined: false });
  });

  it("lets a pattern_mastered event master combined (and lift its score) but not each language", () => {
    const m = scorePattern(meta("p"), inputs({ patternMasteredEvent: true, solved: { cpp: 1 } }));
    expect(m.mastered).toEqual({ cpp: false, python: false, combined: true });
    expect(m.combined).toBe(MASTERY_THRESHOLD);
    expect(m.cpp).toBeCloseTo(0.17);
  });

  it("masters a zero-problem pattern from the template alone", () => {
    const m = scorePattern(meta("p"), inputs({ problemCount: 0, templateMasteredEvent: { python: true } }));
    expect(m.mastered).toEqual({ cpp: false, python: true, combined: true });
  });
});

describe("countMastered / masteredByThemNotMe", () => {
  const full = { templateStability: { cpp: 21, python: 21 }, solved: { cpp: 3, python: 3 } };
  const a = scorePattern(meta("a"), inputs({ templateStability: { cpp: 21 }, solved: { cpp: 3 } })); // cpp only
  const b = scorePattern(meta("b"), inputs(full)); // both
  const c = scorePattern(meta("c"), inputs()); // none
  const d = scorePattern(meta("d"), inputs({ patternMasteredEvent: true })); // combined via event
  const theirs: PatternMastery[] = [a, b, c, d];

  it("counts per view", () => {
    expect(countMastered(theirs, "cpp")).toBe(2);
    expect(countMastered(theirs, "python")).toBe(1);
    expect(countMastered(theirs, "combined")).toBe(3);
    expect(countMastered([], "combined")).toBe(0);
  });

  it("lists patterns they mastered that I haven't", () => {
    const mine = [scorePattern(meta("a"), inputs()), scorePattern(meta("b"), inputs(full))];
    expect(masteredByThemNotMe(theirs, mine, "combined").map((m) => m.patternId)).toEqual(["a", "d"]);
    expect(masteredByThemNotMe(theirs, mine, "python").map((m) => m.patternId)).toEqual([]);
    expect(masteredByThemNotMe(theirs, [], "cpp").map((m) => m.patternId)).toEqual(["a", "b"]);
  });
});
