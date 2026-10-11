import { describe, expect, it } from "vitest";
import { gradeSprintAnswer, normalizeComplexity, percent, sprintMinutes, sprintName, sprintRating } from "./core";

describe("normalizeComplexity", () => {
  it.each([
    ["O(1)", "O(1)"],
    ["O(log n)", "O(log n)"],
    ["O(logn)", "O(log n)"],
    ["O(log(n))", "O(log n)"],
    ["O(n)", "O(n)"],
    ["O(N)", "O(n)"],
    ["O(n log n)", "O(n log n)"],
    ["O(nlogn)", "O(n log n)"],
    ["O(n log(n))", "O(n log n)"],
    ["O(n * log n)", "O(n log n)"],
    ["O(n^2)", "O(n²)"],
    ["O(n2)", "O(n²)"],
    ["O(n²)", "O(n²)"],
    ["O(n*n)", "O(n²)"],
    ["O(2^n)", "O(2^n)"],
    ["O(n*m)", "O(n·m)"],
    ["O(m*n)", "O(n·m)"],
    ["O(m·n)", "O(n·m)"],
    ["O(n · m)", "O(n·m)"],
    ["O(mn)", "O(n·m)"],
  ])("maps %s → %s", (input, expected) => {
    expect(normalizeComplexity(input)).toBe(expected);
  });

  it("extracts the time complexity from mixed time/space text", () => {
    expect(normalizeComplexity("O(n) time, O(1) space")).toBe("O(n)");
    expect(normalizeComplexity("O(1) space, O(n log n) time")).toBe("O(n log n)");
    expect(normalizeComplexity("Time: O(n^2); Space: O(n)")).toBe("O(n²)");
    expect(normalizeComplexity("O(log n) time and O(1) space")).toBe("O(log n)");
    expect(normalizeComplexity("time O(m*n) / space O(m*n)")).toBe("O(n·m)");
  });

  it("returns null when unmappable or only space is given", () => {
    expect(normalizeComplexity("")).toBeNull();
    expect(normalizeComplexity(null)).toBeNull();
    expect(normalizeComplexity("linear")).toBeNull();
    expect(normalizeComplexity("O(n + m) time")).toBeNull();
    expect(normalizeComplexity("O(k log n)")).toBeNull();
    expect(normalizeComplexity("O(1) space")).toBeNull();
  });
});

describe("sprintRating / gradeSprintAnswer", () => {
  const base = {
    answerPatternId: "p1",
    answerComplexityText: "O(n) time, O(1) space",
    timeLimitSeconds: 45,
  };

  it("wrong pattern → again (even with right complexity)", () => {
    const g = gradeSprintAnswer({ ...base, chosenPatternId: "p2", chosenComplexity: "O(n)", responseMs: 1000 });
    expect(g).toMatchObject({ patternCorrect: false, complexityCorrect: true, correct: false, rating: "again" });
  });

  it("timeout (no pattern) → again", () => {
    const g = gradeSprintAnswer({ ...base, chosenPatternId: null, chosenComplexity: null, responseMs: 45_000 });
    expect(g).toMatchObject({ patternCorrect: false, correct: false, rating: "again" });
  });

  it("pattern right, complexity wrong → hard and not correct", () => {
    const g = gradeSprintAnswer({ ...base, chosenPatternId: "p1", chosenComplexity: "O(n²)", responseMs: 1000 });
    expect(g).toMatchObject({ patternCorrect: true, complexityCorrect: false, correct: false, rating: "hard" });
    const none = gradeSprintAnswer({ ...base, chosenPatternId: "p1", chosenComplexity: null, responseMs: 1000 });
    expect(none.rating).toBe("hard");
  });

  it("both right → good, or easy when under a third of the limit", () => {
    const fast = gradeSprintAnswer({ ...base, chosenPatternId: "p1", chosenComplexity: "O(n)", responseMs: 14_999 });
    expect(fast).toMatchObject({ correct: true, rating: "easy", answerComplexity: "O(n)" });
    const slow = gradeSprintAnswer({ ...base, chosenPatternId: "p1", chosenComplexity: "O(n)", responseMs: 15_000 });
    expect(slow.rating).toBe("good");
  });

  it("unmappable answer complexity → only the pattern is graded", () => {
    const g = gradeSprintAnswer({
      ...base,
      answerComplexityText: "O(V + E)",
      chosenPatternId: "p1",
      chosenComplexity: "O(1)",
      responseMs: 30_000,
    });
    expect(g).toMatchObject({ complexityCorrect: null, correct: true, rating: "good", answerComplexity: null });
  });

  it("sprintRating directly", () => {
    expect(sprintRating({ patternCorrect: true, complexityCorrect: null, responseMs: 1, timeLimitSeconds: 30 })).toBe("easy");
    expect(sprintRating({ patternCorrect: false, complexityCorrect: true, responseMs: 1, timeLimitSeconds: 30 })).toBe("again");
  });
});

describe("small helpers", () => {
  it("formats names, minutes and percent", () => {
    expect(sprintName(7, 10)).toBe("Recognition sprint · 7/10");
    expect(sprintMinutes(0)).toBe(1);
    expect(sprintMinutes(150_000)).toBe(3);
    expect(percent(1, 3)).toBe(33);
    expect(percent(0, 0)).toBe(0);
  });
});
