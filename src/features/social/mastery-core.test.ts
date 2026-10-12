import { describe, expect, it } from "vitest";
import { countMastered, masteredByThemNotMe, type PatternMastery } from "./mastery-core";

const pm = (id: string, cpp: boolean, python: boolean): PatternMastery => ({
  patternId: id,
  slug: id,
  name: id,
  category: "test",
  cpp: cpp ? 0.8 : 0.2,
  python: python ? 0.8 : 0.2,
  python2: 0,
  combined: cpp || python ? 0.8 : 0.2,
  mastered: { cpp, python, python2: false, combined: cpp || python },
});

describe("countMastered / masteredByThemNotMe", () => {
  const theirs = [pm("a", true, false), pm("b", true, true), pm("c", false, false), pm("d", false, true)];

  it("counts per view", () => {
    expect(countMastered(theirs, "cpp")).toBe(2);
    expect(countMastered(theirs, "python")).toBe(2);
    expect(countMastered(theirs, "combined")).toBe(3);
    expect(countMastered([], "combined")).toBe(0);
  });

  it("lists patterns they mastered that I haven't", () => {
    const mine = [pm("a", false, false), pm("b", true, true)];
    expect(masteredByThemNotMe(theirs, mine, "combined").map((m) => m.patternId)).toEqual(["a", "d"]);
    expect(masteredByThemNotMe(theirs, mine, "python").map((m) => m.patternId)).toEqual(["d"]);
    expect(masteredByThemNotMe(theirs, [], "cpp").map((m) => m.patternId)).toEqual(["a", "b"]);
  });
});
