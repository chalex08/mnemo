import Link from "next/link";
import { ArrowRightIcon, CircleCheckIcon } from "lucide-react";

import { EmptyState, PatternBadge } from "@/components/shared";
import { Button } from "@/components/ui/button";
import type { MistakeStats } from "@/features/dashboard/types";

import { humaniseCategory, ratio } from "./format";

/** Category counts, largest first, zeros dropped. */
export function sortedCategories(byCategory: MistakeStats["byCategory"]): { category: string; count: number }[] {
  return Object.entries(byCategory)
    .filter(([, count]) => count > 0)
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category));
}

/** Mistake summary: totals, top categories with bars and the most error-prone patterns. Server-safe. */
export function MistakePanel({ stats }: { stats: MistakeStats }) {
  const openLog = (
    <Button asChild variant="outline" size="sm">
      <Link href="/mistakes">
        Open mistake log
        <ArrowRightIcon data-icon="inline-end" aria-hidden />
      </Link>
    </Button>
  );

  if (stats.total === 0) {
    return (
      <EmptyState
        icon={CircleCheckIcon}
        title="No mistakes logged"
        description="When a problem goes wrong, log why — patterns in your mistakes show up here."
        action={openLog}
        className="py-8"
      />
    );
  }

  const categories = sortedCategories(stats.byCategory).slice(0, 5);
  const maxCategory = categories[0]?.count ?? 0;
  const topPatterns = stats.topPatterns.slice(0, 5);

  return (
    <div className="space-y-5">
      <dl className="grid grid-cols-2 gap-3">
        <div className="rounded-lg bg-muted/50 px-3 py-2">
          <dt className="text-xs text-muted-foreground">Total</dt>
          <dd className="text-xl font-semibold tabular-nums">{stats.total}</dd>
        </div>
        <div className="rounded-lg bg-muted/50 px-3 py-2">
          <dt className="text-xs text-muted-foreground">Last 30 days</dt>
          <dd className="text-xl font-semibold tabular-nums">{stats.last30Days}</dd>
        </div>
      </dl>

      <div className="grid gap-5 sm:grid-cols-2">
        <section aria-labelledby="mistake-categories" className="min-w-0 space-y-2">
          <h3 id="mistake-categories" className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Top categories
          </h3>
          <ul className="space-y-2">
            {categories.map((c) => (
              <li key={c.category} className="space-y-1">
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="truncate">{humaniseCategory(c.category)}</span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">{c.count}</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
                  <div
                    className="h-full rounded-full bg-destructive/70"
                    style={{ width: `${Math.max(4, ratio(c.count, maxCategory) * 100)}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="mistake-patterns" className="min-w-0 space-y-2">
          <h3 id="mistake-patterns" className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Top patterns
          </h3>
          {topPatterns.length === 0 ? (
            <p className="text-sm text-muted-foreground">No mistakes linked to a pattern yet.</p>
          ) : (
            <ul className="space-y-2">
              {topPatterns.map((p) => (
                <li key={p.patternId} className="flex items-center justify-between gap-2">
                  <PatternBadge name={p.name} slug={p.slug} className="max-w-full min-w-0 truncate" />
                  <span className="shrink-0 text-sm tabular-nums text-muted-foreground">{p.count}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <div>{openLog}</div>
    </div>
  );
}
