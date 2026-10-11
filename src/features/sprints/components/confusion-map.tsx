import { ArrowRightIcon, ShuffleIcon } from "lucide-react";

import { EmptyState, PatternBadge } from "@/components/shared";
import { cn } from "@/lib/utils";

import type { ConfusionPair } from "../stats";

/** How many of the most common pairs get highlighted. */
const HIGHLIGHT_TOP = 3;

/**
 * History-wide confusion map as a ranked list (actual pattern → pattern picked, with counts and
 * a proportional bar). Top pairs are highlighted. Server-safe; readable at 375px.
 */
export function ConfusionMap({ pairs, className }: { pairs: ConfusionPair[]; className?: string }) {
  if (pairs.length === 0) {
    return (
      <EmptyState
        icon={ShuffleIcon}
        title="No confusions yet"
        description="When you pick the wrong pattern, the mix-up shows up here."
        className={cn("py-8", className)}
      />
    );
  }
  const max = Math.max(...pairs.map((p) => p.count));
  return (
    <ol className={cn("space-y-2", className)} aria-label="Most common confusions">
      {pairs.map((p, i) => {
        const top = i < HIGHLIGHT_TOP && p.count > 0;
        return (
          <li
            key={`${p.actualPatternId}-${p.chosenPatternId}`}
            data-testid="confusion-pair"
            className={cn(
              "rounded-lg border p-3",
              top ? "border-destructive/40 bg-destructive/5" : "bg-card",
            )}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-sm">
                <span className="sr-only">Actual pattern</span>
                <PatternBadge name={p.actualPatternName} slug={p.actualSlug} />
                <ArrowRightIcon className="size-3.5 shrink-0 text-muted-foreground" aria-label="mistaken for" />
                <span className="sr-only">you picked</span>
                <PatternBadge
                  name={p.chosenPatternName}
                  slug={p.chosenSlug}
                  className="border-destructive/30 bg-destructive/10 text-destructive dark:bg-destructive/15"
                />
              </div>
              <span
                className={cn("shrink-0 font-mono text-sm tabular-nums", top && "font-semibold text-destructive")}
                aria-label={`${p.count} times`}
              >
                ×{p.count}
              </span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
              <div
                className={cn("h-full rounded-full", top ? "bg-destructive/70" : "bg-muted-foreground/40")}
                style={{ width: `${Math.max(6, (p.count / max) * 100)}%` }}
              />
            </div>
          </li>
        );
      })}
    </ol>
  );
}
