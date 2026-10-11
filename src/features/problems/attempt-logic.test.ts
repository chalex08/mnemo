import { describe, expect, it } from "vitest";

import {
  activityTypeFor,
  clampDurationSeconds,
  isItemDue,
  isSolvedOutcome,
  needsRecall,
  otherLanguage,
  sessionKindFor,
  shouldCompleteChallenge,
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

  it("flips languages", () => {
    expect(otherLanguage("cpp")).toBe("python");
    expect(otherLanguage("python")).toBe("cpp");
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
  it("posts problem_redo for later attempts", () => {
    expect(activityTypeFor({ outcome: "solved_clean", priorOutcomesInLanguage: ["solved_hints"] })).toBe(
      "problem_redo",
    );
    expect(activityTypeFor({ outcome: "failed", priorOutcomesInLanguage: ["solved_clean"] })).toBe("problem_redo");
    expect(activityTypeFor({ outcome: "read_solution", priorOutcomesInLanguage: ["failed"] })).toBe("problem_redo");
  });
  it("posts nothing for a first-ever unsuccessful attempt", () => {
    expect(activityTypeFor({ outcome: "failed", priorOutcomesInLanguage: [] })).toBeNull();
    expect(activityTypeFor({ outcome: "read_solution", priorOutcomesInLanguage: [] })).toBeNull();
  });
});

describe("shouldCompleteChallenge", () => {
  const solved = { language: "cpp" as const, outcome: "solved_clean" as const };
  it("completes open challenges in a matching language with a solve", () => {
    expect(shouldCompleteChallenge({ status: "pending", language: null }, solved)).toBe(true);
    expect(shouldCompleteChallenge({ status: "accepted", language: "cpp" }, solved)).toBe(true);
    expect(
      shouldCompleteChallenge({ status: "accepted", language: null }, { language: "python", outcome: "solved_hints" }),
    ).toBe(true);
  });
  it("ignores other languages, closed challenges and non-solves", () => {
    expect(shouldCompleteChallenge({ status: "pending", language: "python" }, solved)).toBe(false);
    expect(shouldCompleteChallenge({ status: "completed", language: null }, solved)).toBe(false);
    expect(shouldCompleteChallenge({ status: "declined", language: null }, solved)).toBe(false);
    expect(
      shouldCompleteChallenge({ status: "pending", language: null }, { language: "cpp", outcome: "read_solution" }),
    ).toBe(false);
  });
});

describe("suggestedOtherLanguage", () => {
  it("suggests the unsolved language only when exactly one is solved", () => {
    expect(suggestedOtherLanguage({ cpp: true, python: false })).toBe("python");
    expect(suggestedOtherLanguage({ cpp: false, python: true })).toBe("cpp");
    expect(suggestedOtherLanguage({ cpp: true, python: true })).toBeNull();
    expect(suggestedOtherLanguage({ cpp: false, python: false })).toBeNull();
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
