import { describe, expect, it } from "vitest";
import { categoryBars, patternBars, weeklyByPattern } from "./chart-data";
import { aggregateMistakes, type MistakeStatRow } from "./stats-core";

const NOW = new Date("2026-10-14T12:00:00Z");
const recent = new Date("2026-10-13T00:00:00Z");

function p(id: string, count: number): MistakeStatRow {
  return { category: "edge_case", language: "cpp", patternId: id, patternSlug: id, patternName: `P-${id}`, createdAt: recent, count };
}

describe("chart data", () => {
  it("folds patterns beyond the top N (plus untagged) into Other / none", () => {
    const stats = aggregateMistakes(
      [
        p("a", 5),
        p("b", 4),
        p("c", 1),
        { category: "other", language: null, patternId: null, patternSlug: null, patternName: null, createdAt: recent, count: 2 },
      ],
      NOW,
    );
    const { data, series } = weeklyByPattern(stats, 2);
    expect(series.map((s) => s.label)).toEqual(["P-a", "P-b", "Other / none"]);
    expect(data[11].values).toEqual({ a: 5, b: 4, __other: 3 });
    expect(data[0].values).toEqual({ a: 0, b: 0, __other: 0 });
  });

  it("builds bar rows with filter links, skipping empty categories", () => {
    const stats = aggregateMistakes([p("a", 2)], NOW);
    expect(categoryBars(stats)).toEqual([
      { key: "edge_case", label: "Edge case", href: "/mistakes?category=edge_case", values: { cpp: 2, python: 0, python2: 0, unspecified: 0 } },
    ]);
    expect(patternBars(stats)[0]).toMatchObject({ label: "P-a", href: "/mistakes?pattern=a" });
  });
});
