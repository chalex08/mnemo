"use client";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** "just now", "5m ago", "3h ago", "2d ago", "3w ago", or a short date for older values. */
export function formatRelative(date: Date, now: Date = new Date()): string {
  const diff = now.getTime() - date.getTime();
  if (diff < MINUTE) return "just now";
  if (diff < HOUR) return `${Math.floor(diff / MINUTE)}m ago`;
  if (diff < DAY) return `${Math.floor(diff / HOUR)}h ago`;
  if (diff < 7 * DAY) return `${Math.floor(diff / DAY)}d ago`;
  if (diff < 30 * DAY) return `${Math.floor(diff / (7 * DAY))}w ago`;
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: date.getFullYear() === now.getFullYear() ? undefined : "numeric",
  });
}

/** Relative "last attempted" time; renders "Never" when null. */
export function RelativeTime({ value, className }: { value: Date | string | null; className?: string }) {
  if (!value) return <span className={className ?? "text-muted-foreground"}>Never</span>;
  const date = value instanceof Date ? value : new Date(value);
  return (
    // Server and client clocks/time zones differ slightly; the client value wins.
    <time dateTime={date.toISOString()} title={date.toLocaleString()} className={className} suppressHydrationWarning>
      {formatRelative(date)}
    </time>
  );
}
