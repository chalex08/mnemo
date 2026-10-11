/** Display helpers for mistakes (client- and server-safe). Dates use UTC so server and client agree. */

const DAY_MS = 24 * 60 * 60 * 1000;

const MONTH_DAY = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const MONTH_DAY_YEAR = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

function utcDayNumber(date: Date): number {
  return Math.floor(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) / DAY_MS);
}

/** "Today", "Yesterday", "3d ago" (under a week), "Oct 3" (this year) or "Oct 3, 2025". */
export function formatMistakeDate(date: Date, now: Date = new Date()): string {
  const days = utcDayNumber(now) - utcDayNumber(date);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days}d ago`;
  return date.getUTCFullYear() === now.getUTCFullYear() ? MONTH_DAY.format(date) : MONTH_DAY_YEAR.format(date);
}

/** "Oct 6" from an ISO date (YYYY-MM-DD), for week axis labels. */
export function formatWeekLabel(isoDate: string): string {
  return MONTH_DAY.format(new Date(`${isoDate}T00:00:00Z`));
}
