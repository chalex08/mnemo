import { describe, expect, it } from "vitest";
import { computeStreaks, formatHours, startOfWeekUtc, utcDay } from "./stats-core";

// Wednesday 2026-10-14, mid-day UTC.
const NOW = new Date("2026-10-14T12:00:00Z");

describe("utcDay", () => {
  it("formats the UTC calendar day", () => {
    expect(utcDay(new Date("2026-10-14T23:59:59Z"))).toBe("2026-10-14");
    expect(utcDay(new Date("2026-10-15T00:00:00Z"))).toBe("2026-10-15");
  });
});

describe("computeStreaks", () => {
  it("is zero for no activity", () => {
    expect(computeStreaks([], NOW)).toEqual({ current: 0, longest: 0 });
  });

  it("counts consecutive days ending today", () => {
    expect(computeStreaks(["2026-10-12", "2026-10-13", "2026-10-14"], NOW)).toEqual({ current: 3, longest: 3 });
  });

  it("keeps the streak alive when only yesterday is active", () => {
    expect(computeStreaks(["2026-10-12", "2026-10-13"], NOW)).toEqual({ current: 2, longest: 2 });
  });

  it("resets the current streak after a missed day", () => {
    expect(computeStreaks(["2026-10-11", "2026-10-12"], NOW)).toEqual({ current: 0, longest: 2 });
  });

  it("stops the current streak at a gap", () => {
    expect(computeStreaks(["2026-10-10", "2026-10-11", "2026-10-13", "2026-10-14"], NOW)).toEqual({
      current: 2,
      longest: 2,
    });
  });

  it("reports a longer past run as longest", () => {
    const days = ["2026-09-01", "2026-09-02", "2026-09-03", "2026-09-04", "2026-10-14"];
    expect(computeStreaks(days, NOW)).toEqual({ current: 1, longest: 4 });
  });

  it("ignores duplicates and order", () => {
    expect(computeStreaks(["2026-10-14", "2026-10-13", "2026-10-14", "2026-10-13"], NOW)).toEqual({
      current: 2,
      longest: 2,
    });
  });

  it("accepts a Set and spans month boundaries", () => {
    const now = new Date("2026-11-01T08:00:00Z");
    expect(computeStreaks(new Set(["2026-10-30", "2026-10-31", "2026-11-01"]), now)).toEqual({ current: 3, longest: 3 });
  });

  it("ignores future days for the current streak", () => {
    expect(computeStreaks(["2026-10-16"], NOW)).toEqual({ current: 0, longest: 1 });
  });
});

describe("startOfWeekUtc", () => {
  it("returns Monday 00:00 UTC mid-week", () => {
    expect(startOfWeekUtc(NOW).toISOString()).toBe("2026-10-12T00:00:00.000Z");
  });

  it("returns the same day on a Monday (even at midnight)", () => {
    expect(startOfWeekUtc(new Date("2026-10-12T00:00:00Z")).toISOString()).toBe("2026-10-12T00:00:00.000Z");
    expect(startOfWeekUtc(new Date("2026-10-12T23:59:59Z")).toISOString()).toBe("2026-10-12T00:00:00.000Z");
  });

  it("treats Sunday as the end of the week", () => {
    expect(startOfWeekUtc(new Date("2026-10-18T23:59:59Z")).toISOString()).toBe("2026-10-12T00:00:00.000Z");
    expect(startOfWeekUtc(new Date("2026-10-11T10:00:00Z")).toISOString()).toBe("2026-10-05T00:00:00.000Z");
  });

  it("crosses month and year boundaries", () => {
    // Friday 2027-01-01 → Monday 2026-12-28.
    expect(startOfWeekUtc(new Date("2027-01-01T05:00:00Z")).toISOString()).toBe("2026-12-28T00:00:00.000Z");
  });
});

describe("formatHours", () => {
  it("shows minutes under an hour", () => {
    expect(formatHours(0)).toBe("0 min");
    expect(formatHours(45)).toBe("45 min");
    expect(formatHours(59)).toBe("59 min");
  });

  it("shows hours with one decimal under 10 h", () => {
    expect(formatHours(60)).toBe("1 h");
    expect(formatHours(90)).toBe("1.5 h");
    expect(formatHours(125)).toBe("2.1 h");
  });

  it("rounds to whole hours from 10 h", () => {
    expect(formatHours(600)).toBe("10 h");
    expect(formatHours(631)).toBe("11 h");
  });
});
