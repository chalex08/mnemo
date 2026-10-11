import { datumTotal, type ChartDatum, type ChartSeries } from "./types";

/**
 * Collapsible table view of a chart's data — the accessible, hover-free way to read every value.
 * Server-safe (native <details>).
 */
export function ChartTable({
  data,
  series,
  caption,
  firstColumn,
}: {
  data: readonly ChartDatum[];
  series: readonly ChartSeries[];
  caption: string;
  firstColumn: string;
}) {
  return (
    <details className="group text-xs">
      <summary className="cursor-pointer text-muted-foreground select-none hover:text-foreground">
        Show table
      </summary>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full min-w-max border-collapse tabular-nums">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="border-b text-muted-foreground">
              <th scope="col" className="py-1 pr-3 text-left font-medium">
                {firstColumn}
              </th>
              {series.map((s) => (
                <th key={s.key} scope="col" className="px-2 py-1 text-right font-medium">
                  {s.label}
                </th>
              ))}
              <th scope="col" className="py-1 pl-2 text-right font-medium">
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.key} className="border-b border-border/60 last:border-0">
                <th scope="row" className="py-1 pr-3 text-left font-normal">
                  {d.label}
                </th>
                {series.map((s) => (
                  <td key={s.key} className="px-2 py-1 text-right">
                    {d.values[s.key] ?? 0}
                  </td>
                ))}
                <td className="py-1 pl-2 text-right font-medium">{datumTotal(d, series)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
