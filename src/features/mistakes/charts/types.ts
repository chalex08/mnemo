/**
 * Data-shaped props for the local chart components. Shaped like recharts' inputs
 * (`data` rows keyed by series `key`) so the components can be swapped for recharts later.
 */

export type ChartSeries = {
  /** Key into each datum's `values`. */
  key: string;
  label: string;
  /** Tailwind background classes (light + dark), see ./palette.ts. */
  color: string;
};

export type ChartDatum = {
  /** Stable row/column id. */
  key: string;
  /** Category / x-axis label. */
  label: string;
  /** Optional link for the row label (bar charts). */
  href?: string;
  /** Value per series key; missing keys count as 0. */
  values: Record<string, number>;
};

export function datumTotal(d: ChartDatum, series: readonly ChartSeries[]): number {
  return series.reduce((sum, s) => sum + (d.values[s.key] ?? 0), 0);
}

/** A clean axis maximum (≥ value) and evenly spaced integer ticks from 0. */
export function niceScale(max: number, maxTicks = 4): { max: number; ticks: number[] } {
  if (max <= 0) return { max: 1, ticks: [0, 1] };
  const rough = max / maxTicks;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(1, [1, 2, 5, 10].map((m) => m * magnitude).find((s) => s >= rough) ?? 10 * magnitude);
  const niceMax = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let t = 0; t <= niceMax; t += step) ticks.push(t);
  return { max: niceMax, ticks };
}
