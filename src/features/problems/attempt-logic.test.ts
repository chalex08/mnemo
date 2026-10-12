import { describe, expect, it } from "vitest";

import {
  activityTypeFor,
  clampDurationSeconds,
  isItemDue,
  isSolvedOutcome,
  needsRecall,
  sessionKindFor,
  suggestedOtherLanguage,
} from "./attempt-logic";

describe("outcome helpers", () => {
  it("classifies solves and recall outcomes", () => {
    expect(isSolvedOutcome("solved_clean")).toBe(true);
    expect(isSolvedOutcome("solved_hints")).toBe(true);
    expect(isSolvedOutcome("read_solution")).toBe(false);
    expect(isSolvedOutcome("failed")).toBe(false);
    expect(needsRecall("read_solution")).toBe(true);
    expect(needsRecall("failed")).toBe(true);
    expect(needsRecall("solved_clean")).toBe(false);
  });
});

describe("isItemDue", () => {
  const now = new Date("2026-01-10T12:00:00Z");
  it("is false without an item", () => {
    expect(isItemDue(null, now)).toBe(false);
    expect(isItemDue(undefined, now)).toBe(false);
  });
  it("compares due with now (inclusive)", () => {
    expect(isItemDue({ due: new Date("2026-01-10T12:00:00Z") }, now)).toBe(true);
    expect(isItemDue({ due: new Date("2026-01-09T00:00:00Z") }, now)).toBe(true);
    expect(isItemDue({ due: new Date("2026-01-11T00:00:00Z") }, now)).toBe(false);
  });
});

describe("sessionKindFor", () => {
  it("is review only for a due redo", () => {
    expect(sessionKindFor({ itemDue: true, attemptedBeforeInLanguage: true })).toBe("review");
    expect(sessionKindFor({ itemDue: true, attemptedBeforeInLanguage: false })).toBe("new_problem");
    expect(sessionKindFor({ itemDue: false, attemptedBeforeInLanguage: true })).toBe("new_problem");
    expect(sessionKindFor({ itemDue: false, attemptedBeforeInLanguage: false })).toBe("new_problem");
  });
});

describe("activityTypeFor", () => {
  it("posts problem_solved for the first solve in a language", () => {
    expect(activityTypeFor({ outcome: "solved_clean", priorOutcomesInLanguage: [] })).toBe("problem_solved");
    expect(activityTypeFor({ outcome: "solved_hints", priorOutcomesInLanguage: ["failed", "read_solution"] })).toBe(
      "problem_solved",
    );
  });
  it("posts problem_redo only for a later solve", () => {
    expect(activityTypeFor({ outcome: "solved_clean", priorOutcomesInLanguage: ["solved_hints"] })).toBe(
      "problem_redo",
    );
    expect(activityTypeFor({ outcome: "solved_hints", priorOutcomesInLanguage: ["failed", "solved_clean"] })).toBe(
      "problem_redo",
    );
  });
  it("posts nothing for failed or read-solution attempts, even redos", () => {
    expect(activityTypeFor({ outcome: "failed", priorOutcomesInLanguage: ["solved_clean"] })).toBeNull();
    expect(activityTypeFor({ outcome: "read_solution", priorOutcomesInLanguage: ["failed"] })).toBeNull();
    expect(activityTypeFor({ outcome: "failed", priorOutcomesInLanguage: [] })).toBeNull();
    expect(activityTypeFor({ outcome: "read_solution", priorOutcomesInLanguage: [] })).toBeNull();
  });
});

describe("suggestedOtherLanguage", () => {
  it("suggests the unsolved language only when exactly one is solved", () => {
    expect(suggestedOtherLanguage({ cpp: true, python: false, python2: false })).toBe("python");
    expect(suggestedOtherLanguage({ cpp: false, python: true, python2: false })).toBe("cpp");
    expect(suggestedOtherLanguage({ cpp: true, python: true, python2: false })).toBe("python2");
    expect(suggestedOtherLanguage({ cpp: false, python: false, python2: true })).toBe("cpp");
    expect(suggestedOtherLanguage({ cpp: true, python: true, python2: true })).toBeNull();
    expect(suggestedOtherLanguage({ cpp: false, python: false, python2: false })).toBeNull();
  });
});

describe("clampDurationSeconds", () => {
  it("clamps and rounds", () => {
    expect(clampDurationSeconds(-5)).toBe(0);
    expect(clampDurationSeconds(12.6)).toBe(13);
    expect(clampDurationSeconds(99_999)).toBe(4 * 3600);
    expect(clampDurationSeconds(Number.NaN)).toBe(0);
  });
});
