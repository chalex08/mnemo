import Link from "next/link";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { ChartLegend } from "./chart-legend";
import { ChartTable } from "./chart-table";
import { SeriesTooltipBody, datumAriaLabel } from "./series-tooltip";
import { datumTotal, type ChartDatum, type ChartSeries } from "./types";

export type StackedBarListProps = {
  /** One horizontal bar per datum, in the given order. */
  data: readonly ChartDatum[];
  /** Stack order, left → right. */
  series: readonly ChartSeries[];
  /** Accessible name of the chart, also the table caption. */
  title: string;
  /** Header of the table's first column, e.g. "Category". */
  rowHeader: string;
  className?: string;
};

/**
 * Horizontal stacked bars (one per row) with a value at each bar's tip, a legend, per-row hover/focus
 * tooltip and a table view. 12px marks, 2px surface gap between segments, 4px rounded data end.
 * Labels sit above the bar on phones and in a left column from `sm`. Server-safe.
 */
export function StackedBarList({ data, series, title, rowHeader, className }: StackedBarListProps) {
  const max = Math.max(1, ...data.map((d) => datumTotal(d, series)));
  return (
    <figure className={cn("flex flex-col gap-3", className)} aria-label={title}>
      <ChartLegend series={series} />
      <ul className="flex flex-col gap-2.5">
        {data.map((d) => {
          const total = datumTotal(d, series);
          const visible = series.filter((s) => (d.values[s.key] ?? 0) > 0);
          return (
            <li key={d.key} className="grid grid-cols-1 gap-1 sm:grid-cols-[10rem_1fr] sm:items-center sm:gap-3">
              <div className="truncate text-sm">
                {d.href ? (
                  <Link href={d.href} className="hover:underline">
                    {d.label}
                  </Link>
                ) : (
                  d.label
                )}
              </div>
              <Tooltip>
                <TooltipTrigger asChild>
                  <div
                    tabIndex={0}
                    role="img"
                    aria-label={datumAriaLabel(d, series)}
                    className="group/bar flex h-6 items-center rounded-sm pr-8 outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                  >
                    <div className="relative h-3 w-full">
                      <div
                        className="flex h-3 gap-[2px] transition-opacity group-hover/bar:opacity-80"
                        style={{ width: `${(total / max) * 100}%` }}
                      >
                        {visible.map((s, i) => (
                          <span
                            key={s.key}
                            className={cn(
                              "h-full min-w-[2px]",
                              s.color,
                              i === visible.length - 1 && "rounded-r-[4px]",
                            )}
                            style={{ flexGrow: d.values[s.key], flexBasis: 0 }}
                          />
                        ))}
                      </div>
                      <span
                        className="absolute top-1/2 -translate-y-1/2 pl-1.5 text-xs leading-none text-muted-foreground tabular-nums"
                        style={{ left: `${(total / max) * 100}%` }}
                      >
                        {total}
                      </span>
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
      </ul>
      <ChartTable data={data} series={series} caption={title} firstColumn={rowHeader} />
    </figure>
  );
}
