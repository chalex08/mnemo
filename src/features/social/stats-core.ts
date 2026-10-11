/**
 * Pure, client-safe helpers for social stats (streaks, week boundaries).
 * All day maths is in UTC: the schema stores no per-user time zone.
 */

const DAY_MS = 86_400_000;

/** "YYYY-MM-DD" of a date in UTC. */
export function utcDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Monday 00:00 UTC of the week containing `now`. */
export function startOfWeekUtc(now: Date = new Date()): Date {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const daysSinceMonday = (d.getUTCDay() + 6) % 7;
  return new Date(d.getTime() - daysSinceMonday * DAY_MS);
}

function dayNumber(day: string): number {
  return Math.round(Date.parse(`${day}T00:00:00Z`) / DAY_MS);
}

/**
 * Streaks from a set of active UTC days ("YYYY-MM-DD").
 * `current` counts consecutive active days ending today, or ending yesterday if today has no
 * activity yet (so a streak doesn't reset at midnight before the user has practised).
 */
export function computeStreaks(activeDays: Iterable<string>, now: Date = new Date()): { current: number; longest: number } {
  const nums = [...new Set([...activeDays].map(dayNumber))].sort((a, b) => a - b);
  if (nums.length === 0) return { current: 0, longest: 0 };

  let longest = 1;
  let run = 1;
  for (let i = 1; i < nums.length; i++) {
    run = nums[i] === nums[i - 1] + 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
  }

  const set = new Set(nums);
  const today = dayNumber(utcDay(now));
  let cursor = set.has(today) ? today : today - 1;
  let current = 0;
  while (set.has(cursor)) {
    current++;
    cursor--;
  }
  return { current, longest };
}

/** Minutes → "3.5 h" / "45 min". */
export function formatHours(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = minutes / 60;
  return `${hours >= 10 ? Math.round(hours) : Math.round(hours * 10) / 10} h`;
}
