import { describe, expect, it } from "vitest";
import {
  addDays,
  computeStreak,
  fillForecast,
  fillWeeks,
  isValidTimeZone,
  localDateString,
  milestonesToPost,
  minutesToHours,
  mondayOf,
  safeTimeZone,
  startOfLocalDate,
} from "./stats-core";

describe("date helpers", () => {
  it("addDays crosses months, years and DST-free", () => {
    expect(addDays("2026-01-31", 1)).toBe("2026-02-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2024-03-01", -1)).toBe("2024-02-29");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-10-04", 7)).toBe("2026-10-11");
    expect(addDays("2026-10-12", 0)).toBe("2026-10-12");
    expect(() => addDays("12/10/2026", 1)).toThrow(/Invalid ISO date/);
  });

  it("mondayOf", () => {
    expect(mondayOf("2026-10-12")).toBe("2026-10-12"); // Monday
    expect(mondayOf("2026-10-18")).toBe("2026-10-12"); // Sunday
    expect(mondayOf("2026-10-14")).toBe("2026-10-12");
    expect(mondayOf("2026-01-01")).toBe("2025-12-29"); // Thursday
  });

  it("localDateString uses the time zone", () => {
    const d = new Date("2026-10-12T15:30:00Z");
    expect(localDateString(d, "UTC")).toBe("2026-10-12");
    expect(localDateString(d, "Australia/Sydney")).toBe("2026-10-13"); // UTC+11
    expect(localDateString(d, "America/Los_Angeles")).toBe("2026-10-12");
    expect(localDateString(new Date("2026-10-12T03:00:00Z"), "America/Los_Angeles")).toBe("2026-10-11");
  });

  it("startOfLocalDate handles extreme offsets and DST", () => {
    expect(startOfLocalDate("2026-10-12", "UTC").toISOString()).toBe("2026-10-12T00:00:00.000Z");
    expect(startOfLocalDate("2026-10-13", "Australia/Sydney").toISOString()).toBe("2026-10-12T13:00:00.000Z");
    expect(startOfLocalDate("2026-10-12", "Pacific/Kiritimati").toISOString()).toBe("2026-10-11T10:00:00.000Z");
    expect(startOfLocalDate("2026-10-12", "Pacific/Pago_Pago").toISOString()).toBe("2026-10-12T11:00:00.000Z");
    // Sydney DST starts 2026-10-04 (UTC+10 -> +11).
    expect(startOfLocalDate("2026-10-03", "Australia/Sydney").toISOString()).toBe("2026-10-02T14:00:00.000Z");
    expect(startOfLocalDate("2026-10-05", "Australia/Sydney").toISOString()).toBe("2026-10-04T13:00:00.000Z");
  });

  it("validates time zones", () => {
    expect(isValidTimeZone("Europe/Berlin")).toBe(true);
    expect(isValidTimeZone("Not/AZone")).toBe(false);
    expect(isValidTimeZone("")).toBe(false);
    expect(safeTimeZone("Not/AZone")).toBe("UTC");
    expect(safeTimeZone(undefined)).toBe("UTC");
    expect(safeTimeZone("Asia/Tokyo")).toBe("Asia/Tokyo");
  });
});

describe("computeStreak", () => {
  const today = "2026-10-12";

  it("is zero with no activity", () => {
    expect(computeStreak([], today)).toEqual({ current: 0, longest: 0, activeToday: false });
  });

  it("counts a streak ending today, ignoring duplicates and order", () => {
    const s = computeStreak(["2026-10-12", "2026-10-10", "2026-10-11", "2026-10-11"], today);
    expect(s).toEqual({ current: 3, longest: 3, activeToday: true });
  });

  it("keeps yesterday's streak alive when today is inactive", () => {
    expect(computeStreak(["2026-10-10", "2026-10-11"], today)).toEqual({ current: 2, longest: 2, activeToday: false });
  });

  it("breaks after a missed day", () => {
    expect(computeStreak(["2026-10-09", "2026-10-10"], today)).toEqual({ current: 0, longest: 2, activeToday: false });
  });

  it("finds the longest run anywhere, across month boundaries", () => {
    const old = ["2026-08-29", "2026-08-30", "2026-08-31", "2026-09-01", "2026-09-02"];
    const s = computeStreak([...old, "2026-10-12"], today);
    expect(s).toEqual({ current: 1, longest: 5, activeToday: true });
  });

  it("ignores future dates", () => {
    expect(computeStreak(["2026-10-13", "2026-10-14"], today)).toEqual({ current: 0, longest: 0, activeToday: false });
  });
});

describe("fillWeeks", () => {
  it("fills 12 weeks oldest first and rounds hours", () => {
    const weeks = fillWeeks(
      [
        { weekStart: "2026-10-12", minutes: 95 },
        { weekStart: "2026-09-28", minutes: 60 },
        { weekStart: "2026-09-28", minutes: 30 },
        { weekStart: "2026-01-05", minutes: 600 }, // outside window
      ],
      "2026-10-12",
    );
    expect(weeks).toHaveLength(12);
    expect(weeks[0].weekStart).toBe("2026-07-27");
    expect(weeks[11]).toEqual({ weekStart: "2026-10-12", hours: 1.6 });
    expect(weeks[9]).toEqual({ weekStart: "2026-09-28", hours: 1.5 });
    expect(weeks.reduce((a, w) => a + w.hours, 0)).toBeCloseTo(3.1);
  });

  it("supports a custom count", () => {
    expect(fillWeeks([], "2026-10-12", 2)).toEqual([
      { weekStart: "2026-10-05", hours: 0 },
      { weekStart: "2026-10-12", hours: 0 },
    ]);
  });

  it("minutesToHours", () => {
    expect(minutesToHours(0)).toBe(0);
    expect(minutesToHours(20)).toBe(0.3);
    expect(minutesToHours(90)).toBe(1.5);
  });
});

describe("fillForecast", () => {
  it("folds overdue into today and ignores rows past the window", () => {
    const f = fillForecast(
      [
        { date: "2026-10-01", count: 4 },
        { date: "2026-10-11", count: 1 },
        { date: "2026-10-12", count: 2 },
        { date: "2026-10-14", count: 3 },
        { date: "2026-10-25", count: 7 }, // last day in window
        { date: "2026-10-26", count: 9 }, // outside
      ],
      "2026-10-12",
    );
    expect(f).toHaveLength(14);
    expect(f[0]).toEqual({ date: "2026-10-12", count: 7 });
    expect(f[1]).toEqual({ date: "2026-10-13", count: 0 });
    expect(f[2]).toEqual({ date: "2026-10-14", count: 3 });
    expect(f[13]).toEqual({ date: "2026-10-25", count: 7 });
  });

  it("supports a custom number of days", () => {
    expect(fillForecast([], "2026-12-31", 2)).toEqual([
      { date: "2026-12-31", count: 0 },
      { date: "2027-01-01", count: 0 },
    ]);
  });
});

describe("milestonesToPost", () => {
  it("returns null below the first milestone", () => {
    expect(milestonesToPost(0, [])).toBeNull();
    expect(milestonesToPost(6, [])).toBeNull();
  });

  it("posts the highest reached milestone once", () => {
    expect(milestonesToPost(7, [])).toBe(7);
    expect(milestonesToPost(8, [7])).toBeNull();
    expect(milestonesToPost(30, [7])).toBe(30);
    expect(milestonesToPost(100, [7, 30])).toBe(100);
    expect(milestonesToPost(250, [7, 30, 100])).toBeNull();
  });

  it("never back-fills a lower milestone", () => {
    expect(milestonesToPost(31, [])).toBe(30);
    expect(milestonesToPost(35, [30])).toBeNull();
    // After a reset, reaching 7 again never re-posts 7 (or posts it late after 30).
    expect(milestonesToPost(7, [30])).toBeNull();
    expect(milestonesToPost(7, [7])).toBeNull();
  });
});
