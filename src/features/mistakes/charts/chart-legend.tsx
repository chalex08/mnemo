import { cn } from "@/lib/utils";
import type { ChartSeries } from "./types";

/** Legend row: a swatch (mirrors the bar mark) beside text in text tokens. Server-safe. */
export function ChartLegend({ series, className }: { series: readonly ChartSeries[]; className?: string }) {
  return (
    <ul className={cn("flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground", className)} aria-label="Legend">
      {series.map((s) => (
        <li key={s.key} className="flex items-center gap-1.5">
          <span className={cn("size-2.5 shrink-0 rounded-[3px]", s.color)} aria-hidden />
          {s.label}
        </li>
      ))}
    </ul>
  );
}
