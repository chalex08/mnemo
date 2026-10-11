import { cn } from "@/lib/utils";
import { datumTotal, type ChartDatum, type ChartSeries } from "./types";

/** Tooltip body: title, then every series value-first with a short line key. */
export function SeriesTooltipBody({ datum, series }: { datum: ChartDatum; series: readonly ChartSeries[] }) {
  return (
    <div className="flex flex-col gap-1 py-0.5">
      <div className="font-medium">
        {datum.label} · {datumTotal(datum, series)}
      </div>
      <ul className="flex flex-col gap-0.5">
        {series.map((s) => (
          <li key={s.key} className="flex items-center gap-1.5">
            <span className={cn("h-0.5 w-3 shrink-0 rounded-full", s.color)} aria-hidden />
            <span className="font-semibold tabular-nums">{datum.values[s.key] ?? 0}</span>
            <span className="opacity-75">{s.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Screen-reader summary for one datum, e.g. "Edge case: 5 total, C++ 2, Python 3, Unspecified 0". */
export function datumAriaLabel(datum: ChartDatum, series: readonly ChartSeries[]): string {
  const parts = series.map((s) => `${s.label} ${datum.values[s.key] ?? 0}`);
  return `${datum.label}: ${datumTotal(datum, series)} total, ${parts.join(", ")}`;
}
