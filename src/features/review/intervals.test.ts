import { describe, expect, it } from "vitest";

import { newCardFields } from "@/lib/srs/core";

import { formatInterval, previewIntervals } from "./intervals";

const MIN = 60_000;
const DAY = 86_400_000;

describe("formatInterval", () => {
  it("formats minutes, hours, days, months and years", () => {
    expect(formatInterval(0)).toBe("1m");
    expect(formatInterval(MIN)).toBe("1m");
    expect(formatInterval(10 * MIN)).toBe("10m");
    expect(formatInterval(5 * 60 * MIN)).toBe("5h");
    expect(formatInterval(2 * DAY)).toBe("2d");
    expect(formatInterval(90 * DAY)).toBe("3mo");
    expect(formatInterval(365 * DAY)).toBe("1y");
    expect(formatInterval(548 * DAY)).toBe("1.5y");
  });
});

describe("previewIntervals", () => {
  it("previews a new card", () => {
    const now = new Date("2026-03-10T12:00:00Z");
    const f = newCardFields(now);
    const preview = previewIntervals(
      { ...f, due: f.due.toISOString(), lastReview: null },
      now,
    );
    expect(preview.again).toBe("1m");
    expect(preview.good).toBe("10m");
    expect(preview.easy).toMatch(/d$/);
  });
});
