import { describe, expect, it } from "vitest";
import { formatInterval, intervalHints } from "./intervals";
import { conceptLabel, pairSyntaxCards, parseSyntaxKey } from "./pairing";

describe("parseSyntaxKey", () => {
  it("parses the content's syntax.<pair>.<lang> convention", () => {
    expect(parseSyntaxKey("syntax.heap-min.cpp")).toEqual({ language: "cpp", concept: "heap-min" });
    expect(parseSyntaxKey("syntax.heap-min.python")).toEqual({ language: "python", concept: "heap-min" });
    expect(parseSyntaxKey("syntax.dotted.name.python")).toEqual({ language: "python", concept: "dotted.name" });
    expect(parseSyntaxKey("syntax.heap-min.java")).toBeNull();
    expect(parseSyntaxKey("syntax..cpp")).toBeNull();
  });

  it("pairs cards keyed syntax.<pair>.<lang>", () => {
    const { pairs, onlyCpp } = pairSyntaxCards([
      { key: "syntax.heap-min.cpp", card: "c" },
      { key: "syntax.heap-min.python", card: "p" },
      { key: "syntax.only-cpp.cpp", card: "x" },
    ]);
    expect(pairs).toEqual([{ concept: "heap-min", cpp: "c", python: "p" }]);
    expect(onlyCpp).toEqual([{ concept: "only-cpp", card: "x" }]);
  });

  it("still parses the older syntax-<lang>-<concept> form", () => {
    expect(parseSyntaxKey("syntax-cpp-sort-descending")).toEqual({ language: "cpp", concept: "sort-descending" });
    expect(parseSyntaxKey("syntax-python-max-heap")).toEqual({ language: "python", concept: "max-heap" });
  });

  it("rejects other keys", () => {
    expect(parseSyntaxKey("trigger-sorted-pair-sum")).toBeNull();
    expect(parseSyntaxKey("syntax-java-foo")).toBeNull();
    expect(parseSyntaxKey("syntax-cpp-")).toBeNull();
  });
});

describe("pairSyntaxCards", () => {
  it("pairs matching concepts and lists the rest separately, sorted", () => {
    const result = pairSyntaxCards([
      { key: "syntax-python-max-heap", card: "py-heap" },
      { key: "syntax-cpp-sort-descending", card: "cpp-sort" },
      { key: "syntax-cpp-max-heap", card: "cpp-heap" },
      { key: "syntax-python-zip", card: "py-zip" },
      { key: "syntax-python-enumerate", card: "py-enum" },
      { key: "trigger-sorted-pair-sum", card: "ignored" },
    ]);
    expect(result.pairs).toEqual([{ concept: "max-heap", cpp: "cpp-heap", python: "py-heap" }]);
    expect(result.onlyCpp).toEqual([{ concept: "sort-descending", card: "cpp-sort" }]);
    expect(result.onlyPython).toEqual([
      { concept: "enumerate", card: "py-enum" },
      { concept: "zip", card: "py-zip" },
    ]);
  });

  it("keeps the first card when a key repeats", () => {
    const result = pairSyntaxCards([
      { key: "syntax-cpp-a", card: 1 },
      { key: "syntax-cpp-a", card: 2 },
      { key: "syntax-python-a", card: 3 },
    ]);
    expect(result.pairs).toEqual([{ concept: "a", cpp: 1, python: 3 }]);
  });

  it("handles empty input", () => {
    expect(pairSyntaxCards([])).toEqual({ pairs: [], onlyCpp: [], onlyPython: [] });
  });

  it("labels concepts", () => {
    expect(conceptLabel("sort-descending")).toBe("Sort descending");
  });
});

describe("interval hints", () => {
  it("formats intervals", () => {
    expect(formatInterval(30_000)).toBe("<1m");
    expect(formatInterval(10 * 60_000)).toBe("10m");
    expect(formatInterval(3 * 3_600_000)).toBe("3h");
    expect(formatInterval(4 * 86_400_000)).toBe("4d");
    expect(formatInterval(90 * 86_400_000)).toBe("3mo");
    expect(formatInterval(548 * 86_400_000)).toBe("1.5y");
  });

  it("gives increasing hints for a new card", () => {
    const now = new Date("2026-03-10T12:00:00Z");
    const hints = intervalHints(null, now);
    expect(Object.keys(hints)).toEqual(["again", "hard", "good", "easy"]);
    expect(hints.easy).toMatch(/d$/);
    expect(hints.again).toMatch(/m$/);
  });
});
