import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { ChartLegend } from "./chart-legend";
import { ChartTable } from "./chart-table";
import { SeriesTooltipBody, datumAriaLabel } from "./series-tooltip";
import { datumTotal, niceScale, type ChartDatum, type ChartSeries } from "./types";

export type StackedColumnChartProps = {
  /** One column per datum, left → right (e.g. oldest week first). */
  data: readonly ChartDatum[];
  /** Stack order, bottom → top. */
  series: readonly ChartSeries[];
  title: string;
  /** Header of the table's first column, e.g. "Week of". */
  columnHeader: string;
  /** Plot height in px (default 160). */
  height?: number;
  className?: string;
};

/**
 * Vertical stacked columns on one y-axis with hairline gridlines, a legend, per-column hover/focus tooltip
 * listing every series, and a table view. Columns are capped at 24px; 2px surface gap between segments;
 * 4px rounded cap. Only the latest and the peak columns carry a value label. X labels thin out on phones.
 * Server-safe.
 */
export function StackedColumnChart({
  data,
  series,
  title,
  columnHeader,
  height = 160,
  className,
}: StackedColumnChartProps) {
  const totals = data.map((d) => datumTotal(d, series));
  const { max, ticks } = niceScale(Math.max(0, ...totals));
  const peakIndex = totals.reduce((best, t, i) => (t > totals[best] ? i : best), 0);
  const last = data.length - 1;

  return (
    <figure className={cn("flex flex-col gap-3", className)} aria-label={title}>
      <ChartLegend series={series} />
      <div className="mt-2 flex gap-2">
        {/* Y axis ticks */}
        <div className="relative w-6 shrink-0 text-right text-[10px] text-muted-foreground tabular-nums" style={{ height }} aria-hidden>
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 translate-y-1/2 leading-none" style={{ bottom: `${(t / max) * 100}%` }}>
              {t}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative" style={{ height }}>
            {/* Gridlines (hairline, solid, recessive); the 0 line doubles as the baseline. */}
            {ticks.map((t) => (
              <div
                key={t}
                aria-hidden
                className={cn("absolute inset-x-0 border-t", t === 0 ? "border-border" : "border-border/50")}
                style={{ bottom: `${(t / max) * 100}%` }}
              />
            ))}
            <ol className="absolute inset-0 flex items-end gap-[2px] sm:gap-1">
              {data.map((d, i) => {
                const total = totals[i];
                const visible = series.filter((s) => (d.values[s.key] ?? 0) > 0);
                const showValue = total > 0 && (i === last || i === peakIndex);
                return (
                  <li key={d.key} className="flex h-full flex-1 justify-center">
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <div
                          tabIndex={0}
                          role="img"
                          aria-label={datumAriaLabel(d, series)}
                          className="group/col relative flex h-full w-full items-end justify-center rounded-sm outline-none hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring/50"
                        >
                          {showValue ? (
                            <span
                              className="absolute pb-0.5 text-[10px] leading-none text-muted-foreground tabular-nums"
                              style={{ bottom: `${(total / max) * 100}%` }}
                            >
                              {total}
                            </span>
                          ) : null}
                          <div
                            className="flex w-full max-w-6 flex-col-reverse gap-[2px] transition-opacity group-hover/col:opacity-80"
                            style={{ height: `${(total / max) * 100}%` }}
                          >
                            {visible.map((s, j) => (
                              <span
                                key={s.key}
                                className={cn("min-h-[2px] w-full", s.color, j === visible.length - 1 && "rounded-t-[4px]")}
                                style={{ flexGrow: d.values[s.key], flexBasis: 0 }}
                              />
                            ))}
                          </div>
                        </div>
                      </TooltipTrigger>
                      <TooltipContent side="top">
                        <SeriesTooltipBody datum={d} series={series} />
                      </TooltipContent>
                    </Tooltip>
                  </li>
                );
              })}
            </ol>
          </div>
          {/* X labels: every 3rd (from the latest) on phones, every 2nd from sm. */}
          <div className="mt-1 flex gap-[2px] text-[10px] text-muted-foreground sm:gap-1" aria-hidden>
            {data.map((d, i) => {
              const fromEnd = last - i;
              return (
                <span
                  key={d.key}
                  className={cn(
                    "flex-1 overflow-visible text-center whitespace-nowrap",
                    fromEnd % 3 !== 0 && "max-sm:invisible",
                    fromEnd % 2 !== 0 && "sm:invisible",
                  )}
                >
                  {d.label}
                </span>
              );
            })}
          </div>
        </div>
      </div>
      <ChartTable data={data} series={series} caption={title} firstColumn={columnHeader} />
    </figure>
  );
}
