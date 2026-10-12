import { describe, expect, it } from "vitest";
import { mistakeCategoryLabel } from "./categories";
import { niceScale } from "./charts/types";
import { hasActiveFilters, mistakesHref, parseMistakeFilters } from "./filters";
import { formatMistakeDate, formatWeekLabel } from "./format";

describe("parseMistakeFilters", () => {
  it("accepts valid values", () => {
    expect(
      parseMistakeFilters({ category: "edge_case", pattern: "two-pointers", language: "python", page: "3" }),
    ).toEqual({ category: "edge_case", pattern: "two-pointers", language: "python", page: 3 });
    expect(parseMistakeFilters({ language: "none" }).language).toBe("none");
  });

  it("ignores invalid values and takes the first of repeated params", () => {
    expect(
      parseMistakeFilters({ category: "nope", pattern: "Bad Slug!", language: "java", page: "-2" }),
    ).toEqual({ category: null, pattern: null, language: null, page: 1 });
    expect(parseMistakeFilters({ category: ["other", "edge_case"], page: "abc" })).toMatchObject({
      category: "other",
      page: 1,
    });
    expect(parseMistakeFilters({}).page).toBe(1);
  });

  it("round-trips through mistakesHref", () => {
    const f = parseMistakeFilters({ category: "other", language: "none", page: "2" });
    expect(mistakesHref(f)).toBe("/mistakes?category=other&language=none&page=2");
    expect(mistakesHref({ page: 1 })).toBe("/mistakes");
    expect(hasActiveFilters(f)).toBe(true);
    expect(hasActiveFilters(parseMistakeFilters({ page: "4" }))).toBe(false);
  });
});

describe("labels and formatting", () => {
  it("labels language syntax per language", () => {
    expect(mistakeCategoryLabel("language_syntax", "python")).toBe("Python 3 syntax");
    expect(mistakeCategoryLabel("language_syntax", "python2")).toBe("Python 2 syntax");
    expect(mistakeCategoryLabel("language_syntax", "cpp")).toBe("C++ syntax");
    expect(mistakeCategoryLabel("language_syntax", null)).toBe("Language syntax");
    expect(mistakeCategoryLabel("edge_case", "cpp")).toBe("Edge case");
  });

  it("formats dates relative to now (UTC)", () => {
    const now = new Date("2026-10-14T12:00:00Z");
    expect(formatMistakeDate(new Date("2026-10-14T00:01:00Z"), now)).toBe("Today");
    expect(formatMistakeDate(new Date("2026-10-13T23:59:00Z"), now)).toBe("Yesterday");
    expect(formatMistakeDate(new Date("2026-10-09T10:00:00Z"), now)).toBe("5d ago");
    expect(formatMistakeDate(new Date("2026-10-01T10:00:00Z"), now)).toBe("Oct 1");
    expect(formatMistakeDate(new Date("2025-12-31T10:00:00Z"), now)).toBe("Dec 31, 2025");
    expect(formatWeekLabel("2026-10-12")).toBe("Oct 12");
  });

  it("builds clean axis scales", () => {
    expect(niceScale(0)).toEqual({ max: 1, ticks: [0, 1] });
    expect(niceScale(3)).toEqual({ max: 3, ticks: [0, 1, 2, 3] });
    expect(niceScale(7)).toEqual({ max: 8, ticks: [0, 2, 4, 6, 8] });
    expect(niceScale(23)).toEqual({ max: 30, ticks: [0, 10, 20, 30] });
  });
});
