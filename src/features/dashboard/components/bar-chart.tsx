import { cn } from "@/lib/utils";

export type BarDatum = {
  /** Short axis label, e.g. "Sep 1" or "Today". */
  label: string;
  value: number;
  /** Hover text (native title); defaults to "label: value". */
  title?: string;
  /** Text shown above the bar (e.g. a count); omitted when undefined. */
  valueLabel?: string;
  /** Visually emphasise this bar (e.g. the current week / today). */
  highlight?: boolean;
};

export type BarChartProps = {
  data: BarDatum[];
  /** Scale maximum; defaults to the largest value (or the target line, if larger). */
  max?: number;
  /** Draws a dashed horizontal line at this value. */
  targetLine?: { value: number; label: string };
  /** Plot height in px (excluding axis labels). */
  height?: number;
  /** Accessible summary of the chart. */
  ariaLabel: string;
  /** Column headings for the visually hidden data table. */
  tableHeaders?: [string, string];
  /** Show every n-th axis label below the sm breakpoint (default 3). */
  mobileLabelEvery?: number;
  /** Show every n-th axis label from sm up (default 1). */
  desktopLabelEvery?: number;
  className?: string;
};

/**
 * Dependency-free bar chart built from flex divs. Shrinks with its container (no horizontal scroll),
 * exposes a summary via role="img" and the raw data in a visually hidden table. Server-safe.
 */
export function BarChart({
  data,
  max,
  targetLine,
  height = 160,
  ariaLabel,
  tableHeaders = ["Label", "Value"],
  mobileLabelEvery = 3,
  desktopLabelEvery = 1,
  className,
}: BarChartProps) {
  const dataMax = data.reduce((m, d) => Math.max(m, d.value), 0);
  const scaleMax = Math.max(max ?? 0, dataMax, targetLine?.value ?? 0) || 1;
  const pct = (v: number) => `${Math.min(100, Math.max(0, (v / scaleMax) * 100))}%`;
  // Leave headroom above the tallest bar for its value label and the target label.
  const plotHeight = Math.max(40, height - 16);

  return (
    <div className={cn("w-full min-w-0", className)}>
      <div role="img" aria-label={ariaLabel}>
        <div className="relative w-full pt-4" style={{ height }}>
          <div className="relative flex w-full items-end gap-1 sm:gap-1.5" style={{ height: plotHeight }}>
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-border" aria-hidden />
            {targetLine && targetLine.value > 0 ? (
              <div
                className="pointer-events-none absolute inset-x-0 z-10 border-t border-dashed border-warning"
                style={{ bottom: pct(targetLine.value) }}
                aria-hidden
              >
                <span className="absolute -top-4 right-0 rounded bg-card/80 px-1 text-[10px] leading-4 font-medium text-warning">
                  {targetLine.label}
                </span>
              </div>
            ) : null}
            {data.map((d, i) => (
              <div
                key={`${d.label}-${i}`}
                className="relative flex h-full min-w-0 flex-1 flex-col items-center justify-end"
                title={d.title ?? `${d.label}: ${d.value}`}
              >
                <div
                  className={cn(
                    "relative w-full max-w-10 rounded-t-sm",
                    d.value > 0 ? (d.highlight ? "bg-primary" : "bg-primary/55") : "bg-transparent",
                  )}
                  style={{ height: d.value > 0 ? `max(2px, ${pct(d.value)})` : 0 }}
                >
                  {d.valueLabel !== undefined ? (
                    <span className="absolute bottom-full left-1/2 mb-0.5 -translate-x-1/2 text-[10px] leading-none font-medium whitespace-nowrap tabular-nums text-muted-foreground">
                      {d.valueLabel}
                    </span>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="mt-1.5 flex w-full gap-1 sm:gap-1.5" aria-hidden>
          {data.map((d, i) => (
            <div
              key={`${d.label}-${i}`}
              className={cn(
                "min-w-0 flex-1 text-center text-[10px] leading-tight whitespace-nowrap text-muted-foreground",
                d.highlight && "font-medium text-foreground",
              )}
            >
              <span
                className={cn(
                  i % mobileLabelEvery === 0 ? "inline" : "hidden",
                  i % desktopLabelEvery === 0 ? "sm:inline" : "sm:hidden",
                )}
              >
                {d.label}
              </span>
            </div>
          ))}
        </div>
      </div>
      <table className="sr-only">
        <thead>
          <tr>
            <th scope="col">{tableHeaders[0]}</th>
            <th scope="col">{tableHeaders[1]}</th>
          </tr>
        </thead>
        <tbody>
          {data.map((d, i) => (
            <tr key={`${d.label}-${i}`}>
              <td>{d.title ?? d.label}</td>
              <td>{d.valueLabel ?? d.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
