import { describe, expect, it } from "vitest";

import {
  formatForecastLabel,
  formatHours,
  formatPercent,
  formatWeekLabel,
  humaniseCategory,
  isMasteryView,
  levelClass,
  masteryTooltip,
  ratio,
} from "./format";

describe("humaniseCategory", () => {
  it("turns snake_case into a sentence", () => {
    expect(humaniseCategory("off_by_one")).toBe("Off by one");
    expect(humaniseCategory("missed_signal")).toBe("Missed signal");
    expect(humaniseCategory("other")).toBe("Other");
  });
  it("uses overrides", () => {
    expect(humaniseCategory("brute_force_tle")).toBe("Brute force / TLE");
  });
});

describe("dates", () => {
  it("formats week starts without shifting a day", () => {
    expect(formatWeekLabel("2026-09-01")).toBe("Sep 1");
    expect(formatWeekLabel("2026-12-28")).toBe("Dec 28");
  });
  it("labels the first forecast day Today", () => {
    expect(formatForecastLabel("2026-10-12", 0)).toBe("Today");
    expect(formatForecastLabel("2026-10-13", 1)).toBe("Oct 13");
  });
});

describe("formatHours", () => {
  it("keeps at most one decimal", () => {
    expect(formatHours(3.5)).toBe("3.5");
    expect(formatHours(7)).toBe("7");
    expect(formatHours(2.96)).toBe("3");
    expect(formatHours(0.04)).toBe("0");
    expect(formatHours(0)).toBe("0");
    expect(formatHours(Number.NaN)).toBe("0");
  });
});

describe("percent and tooltip", () => {
  it("clamps and rounds", () => {
    expect(formatPercent(0.734)).toBe("73%");
    expect(formatPercent(1.4)).toBe("100%");
    expect(formatPercent(-1)).toBe("0%");
  });
  it("builds the tile tooltip", () => {
    expect(masteryTooltip({ template: 0.5, problems: 0.25, recognition: 1 })).toBe(
      "Template 50% · Problems 25% · Recognition 100%",
    );
  });
});

describe("levelClass", () => {
  it("is muted at 0 and increases intensity", () => {
    expect(levelClass(0)).toContain("bg-muted");
    expect(levelClass(1)).toContain("bg-primary/15");
    expect(levelClass(2)).toContain("bg-primary/35");
    expect(levelClass(3)).toContain("bg-primary/60");
    expect(levelClass(4)).toContain("bg-primary/90");
  });
});

describe("misc", () => {
  it("validates views", () => {
    expect(isMasteryView("cpp")).toBe(true);
    expect(isMasteryView("combined")).toBe(true);
    expect(isMasteryView("java")).toBe(false);
    expect(isMasteryView(undefined)).toBe(false);
  });
  it("computes safe ratios", () => {
    expect(ratio(5, 10)).toBe(0.5);
    expect(ratio(5, 0)).toBe(0);
    expect(ratio(20, 10)).toBe(1);
  });
});
