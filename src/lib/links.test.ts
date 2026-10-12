import { describe, expect, it } from "vitest";
import { problemHref } from "./links";

describe("problemHref", () => {
  it("adds only the parameters given", () => {
    expect(problemHref("two-sum")).toBe("/problems/two-sum");
    expect(problemHref("two-sum", { language: "python" })).toBe("/problems/two-sum?language=python");
    expect(problemHref("two-sum", { language: "cpp", challengeId: "c-1", from: "today" })).toBe(
      "/problems/two-sum?language=cpp&challenge=c-1&from=today",
    );
    expect(problemHref("a b", { language: null, challengeId: null })).toBe("/problems/a%20b");
  });
});
