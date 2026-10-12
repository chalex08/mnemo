import Link from "next/link";

import { UserLink } from "@/components/shared";
import { cn } from "@/lib/utils";

import {
  LANGUAGE_FILTER_LABELS,
  METRIC_CONFIG,
  METRICS,
  PERIOD_LABELS,
  RANK_MEDALS,
  leaderboardHref,
  type LeaderboardState,
} from "./core";
import type { LeaderboardRow } from "./queries";

/** Metric tabs as a horizontally scrollable row of links (never overflows the page at 375px). Server-safe. */
export function MetricTabs({ state }: { state: LeaderboardState }) {
  return (
    <nav aria-label="Leaderboard metric" className="-mx-1 mb-4 overflow-x-auto px-1 pb-1">
      <ul className="flex w-max min-w-full gap-1 border-b">
        {METRICS.map((metric) => {
          const active = metric === state.metric;
          return (
            <li key={metric}>
              <Link
                href={leaderboardHref({ ...state, metric })}
                aria-current={active ? "page" : undefined}
                scroll={false}
                className={cn(
                  "-mb-px inline-flex h-9 items-center border-b-2 px-3 text-sm font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
                  active
                    ? "border-primary text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {METRIC_CONFIG[metric].label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function Segmented({
  label,
  options,
}: {
  label: string;
  options: { key: string; label: string; href: string; active: boolean }[];
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-lg border bg-muted/40 p-0.5">
      {options.map((o) => (
        <Link
          key={o.key}
          href={o.href}
          scroll={false}
          aria-current={o.active ? "true" : undefined}
          className={cn(
            "inline-flex h-7 items-center rounded-md px-2.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
            o.active ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {o.label}
        </Link>
      ))}
    </div>
  );
}

/** Period toggle and language filter for the current metric (whichever it supports). Server-safe. */
export function LeaderboardFilters({ state }: { state: LeaderboardState }) {
  const config = METRIC_CONFIG[state.metric];
  if (!config.periods && !config.languages) return null;
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      {config.periods ? (
        <Segmented
          label="Period"
          options={config.periods.map((period) => ({
            key: period,
            label: PERIOD_LABELS[period],
            href: leaderboardHref({ ...state, period }),
            active: period === state.period,
          }))}
        />
      ) : null}
      {config.languages ? (
        <Segmented
          label="Language"
          options={config.languages.map((language) => ({
            key: language,
            label: LANGUAGE_FILTER_LABELS[language],
            href: leaderboardHref({ ...state, language }),
            active: language === state.language,
          }))}
        />
      ) : null}
    </div>
  );
}

export function leaderboardTitle(state: LeaderboardState): string {
  const config = METRIC_CONFIG[state.metric];
  const parts = [config.description];
  if (state.period) parts.push(PERIOD_LABELS[state.period]);
  if (state.language && state.language !== "all" && state.language !== "combined") {
    parts.push(LANGUAGE_FILTER_LABELS[state.language]);
  }
  return parts.join(" · ");
}

/** Ranked list with medals for the top 3 and the viewer's row highlighted. Server-safe. */
export function LeaderboardList({ rows, title }: { rows: LeaderboardRow[]; title: string }) {
  return (
    <section aria-labelledby="leaderboard-title" className="rounded-xl border">
      <h2 id="leaderboard-title" className="border-b px-4 py-3 text-sm font-medium text-muted-foreground">
        {title}
      </h2>
      <ol aria-label="Rankings" className="divide-y">
        {rows.map((row) => (
          <li
            key={row.userId}
            data-viewer={row.isViewer ? "true" : undefined}
            aria-current={row.isViewer ? "true" : undefined}
            className={cn(
              "flex items-center gap-3 px-4 py-3",
              row.isViewer && "bg-primary/10 shadow-[inset_3px_0_0_var(--primary)]",
            )}
          >
            <span
              className="w-8 shrink-0 text-center text-sm font-semibold tabular-nums text-muted-foreground"
              aria-label={row.scored ? `Rank ${row.rank}` : "Not ranked yet"}
            >
              {!row.scored ? (
                "–"
              ) : RANK_MEDALS[row.rank] ? (
                <span className="text-lg">{RANK_MEDALS[row.rank]}</span>
              ) : (
                row.rank
              )}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-2">
                <UserLink
                  username={row.username}
                  displayName={row.displayName}
                  avatarUrl={row.avatarUrl}
                  className="min-w-0"
                />
                {row.isViewer ? (
                  <span className="shrink-0 rounded-full bg-primary/15 px-1.5 py-0.5 text-[0.65rem] font-medium text-primary">
                    You
                  </span>
                ) : null}
              </div>
              {row.detail ? <p className="mt-0.5 truncate pl-8 text-xs text-muted-foreground">{row.detail}</p> : null}
            </div>
            <span className="shrink-0 text-right text-sm font-semibold tabular-nums">{row.display}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
