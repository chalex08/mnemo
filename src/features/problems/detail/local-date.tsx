"use client";

/** Date in the viewer's locale/time zone (server render may differ, hence suppressHydrationWarning). */
export function LocalDate({ date, withTime = false }: { date: Date; withTime?: boolean }) {
  const text = withTime
    ? date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
    : date.toLocaleDateString(undefined, { dateStyle: "medium" });
  return (
    <time dateTime={date.toISOString()} suppressHydrationWarning>
      {text}
    </time>
  );
}
