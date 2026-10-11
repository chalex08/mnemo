/**
 * Pure date / streak / bucketing helpers for the dashboard. Client-safe (no DB access).
 *
 * All "local dates" are ISO calendar dates (YYYY-MM-DD) in the user's IANA time zone.
 * Date arithmetic on those strings is done in UTC so it is immune to DST.
 */
import { startOfDay } from "@/lib/srs/core";
import type { ForecastDay, Streak, WeekHours } from "./types";

/** Streak lengths (days) that post a `streak_milestone` activity event, ascending. */
export const STREAK_MILESTONES = [7, 30, 100] as const;

const DAY_MS = 86_400_000;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseIsoDate(isoDate: string): number {
  const m = ISO_DATE.exec(isoDate);
  if (!m) throw new Error(`Invalid ISO date "${isoDate}" (expected YYYY-MM-DD)`);
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function formatUtcDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** True if `timeZone` is a valid IANA time zone name for this runtime. */
export function isValidTimeZone(timeZone: string): boolean {
  if (!timeZone) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** Returns `timeZone` if valid, else "UTC" (never pass unvalidated zones to Postgres). */
export function safeTimeZone(timeZone: string | null | undefined): string {
  return timeZone && isValidTimeZone(timeZone) ? timeZone : "UTC";
}

/** Calendar date (YYYY-MM-DD) of instant `date` in `timeZone`. */
export function localDateString(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** `isoDate` shifted by `n` calendar days. */
export function addDays(isoDate: string, n: number): string {
  return formatUtcDate(parseIsoDate(isoDate) + n * DAY_MS);
}

/** The Monday on or before `isoDate` (ISO weeks start on Monday). */
export function mondayOf(isoDate: string): string {
  const ms = parseIsoDate(isoDate);
  const dow = new Date(ms).getUTCDay(); // 0 = Sunday
  return formatUtcDate(ms - ((dow + 6) % 7) * DAY_MS);
}

/** The instant local midnight starts on calendar date `isoDate` in `timeZone`. */
export function startOfLocalDate(isoDate: string, timeZone: string): Date {
  const midnightUtc = parseIsoDate(isoDate);
  // Noon UTC falls on `isoDate` locally for offsets -12..+11; midnight UTC does for 0..+14.
  const noon = new Date(midnightUtc + 12 * 3600_000);
  const probe = localDateString(noon, timeZone) === isoDate ? noon : new Date(midnightUtc);
  return startOfDay(probe, timeZone);
}

/**
 * Current and longest streak of active days.
 * The current streak ends today, or yesterday if today has no activity yet (then
 * `activeToday` is false). Dates after `today` are ignored.
 */
export function computeStreak(activeDays: string[], today: string): Streak {
  const days = [...new Set(activeDays)].filter((d) => d <= today).sort();
  const set = new Set(days);

  const activeToday = set.has(today);
  let current = 0;
  let cursor = activeToday ? today : addDays(today, -1);
  while (set.has(cursor)) {
    current += 1;
    cursor = addDays(cursor, -1);
  }

  let longest = 0;
  let run = 0;
  let prev: string | null = null;
  for (const d of days) {
    run = prev !== null && addDays(prev, 1) === d ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = d;
  }
  return { current, longest, activeToday };
}

/** Minutes -> hours rounded to one decimal. */
export function minutesToHours(minutes: number): number {
  return Math.round((minutes / 60) * 10) / 10;
}

/**
 * `count` consecutive weeks (oldest first) ending with `currentMonday`, filling gaps with 0.
 * Rows outside the window are ignored; rows for the same week are summed.
 */
export function fillWeeks(
  rows: { weekStart: string; minutes: number }[],
  currentMonday: string,
  count = 12,
): WeekHours[] {
  const byWeek = new Map<string, number>();
  for (const r of rows) byWeek.set(r.weekStart, (byWeek.get(r.weekStart) ?? 0) + Number(r.minutes));
  const out: WeekHours[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const weekStart = addDays(currentMonday, -7 * i);
    out.push({ weekStart, hours: minutesToHours(byWeek.get(weekStart) ?? 0) });
  }
  return out;
}

/**
 * `days` consecutive days starting today. Rows dated before today (overdue) fold into
 * today; rows after the window are ignored.
 */
export function fillForecast(rows: { date: string; count: number }[], today: string, days = 14): ForecastDay[] {
  const out: ForecastDay[] = Array.from({ length: days }, (_, i) => ({ date: addDays(today, i), count: 0 }));
  const index = new Map(out.map((d, i) => [d.date, i]));
  for (const r of rows) {
    const i = r.date < today ? 0 : index.get(r.date);
    if (i !== undefined && out[i]) out[i].count += Number(r.count);
  }
  return out;
}

/**
 * Which streak milestone (if any) to post now. Returns the highest milestone M <= `current`
 * such that no already-posted value >= M exists, else null. So each milestone is posted at most
 * once ever, and a lower milestone is never back-filled after a higher one.
 */
export function milestonesToPost(current: number, alreadyPostedDays: number[]): number | null {
  const reached = STREAK_MILESTONES.filter((m) => m <= current);
  const highest = reached[reached.length - 1];
  if (highest === undefined) return null;
  return alreadyPostedDays.some((d) => d >= highest) ? null : highest;
}
