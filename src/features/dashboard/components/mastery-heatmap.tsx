import Link from "next/link";
import { LayoutGridIcon } from "lucide-react";

import { EmptyState } from "@/components/shared";
import type { MasteryLevel, PatternMastery } from "@/features/dashboard/types";
import { cn } from "@/lib/utils";

import { LEVEL_LABELS, levelClass, masteryTooltip } from "./format";

type CategoryGroup = { category: string; minOrder: number; patterns: PatternMastery[] };

/** Groups patterns by category; categories and tiles follow orderIndex. */
export function groupByCategory(patterns: PatternMastery[]): CategoryGroup[] {
  const groups = new Map<string, CategoryGroup>();
  for (const p of [...patterns].sort((a, b) => a.orderIndex - b.orderIndex)) {
    const key = p.category || "Other";
    const group = groups.get(key);
    if (group) group.patterns.push(p);
    else groups.set(key, { category: key, minOrder: p.orderIndex, patterns: [p] });
  }
  return [...groups.values()].sort((a, b) => a.minOrder - b.minOrder);
}

const LEVELS: MasteryLevel[] = [0, 1, 2, 3, 4];

/** Legend swatches for the mastery scale. Server-safe. */
export function MasteryLegend({ className }: { className?: string }) {
  return (
    <ul className={cn("flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground", className)}>
      {LEVELS.map((level) => (
        <li key={level} className="flex items-center gap-1.5">
          <span className={cn("size-3 rounded-sm ring-1 ring-inset", levelClass(level))} aria-hidden />
          {LEVEL_LABELS[level]}
        </li>
      ))}
    </ul>
  );
}

/** Pattern mastery heatmap: tiles grouped by category, coloured by level, each linking to the pattern. */
export function MasteryHeatmap({ patterns }: { patterns: PatternMastery[] }) {
  if (patterns.length === 0) {
    return (
      <EmptyState
        icon={LayoutGridIcon}
        title="No patterns yet"
        description="Patterns appear here once the content is seeded."
        className="py-8"
      />
    );
  }

  const groups = groupByCategory(patterns);
  return (
    <div className="space-y-4">
      {groups.map((group) => (
        <section key={group.category} aria-label={group.category} className="space-y-2">
          <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{group.category}</h3>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
            {group.patterns.map((p) => (
              <li key={p.patternId} className="min-w-0">
                <Link
                  href={`/patterns/${p.slug}`}
                  title={masteryTooltip(p.components)}
                  aria-label={`${p.name}: ${p.score} out of 100. ${masteryTooltip(p.components)}`}
                  className={cn(
                    "flex h-full min-h-14 flex-col justify-between gap-1 rounded-lg px-2.5 py-2 ring-1 ring-inset transition-[filter,box-shadow] hover:brightness-110 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                    levelClass(p.level),
                  )}
                >
                  <span className="line-clamp-2 text-xs leading-snug font-medium">{p.name}</span>
                  <span className="text-sm font-semibold tabular-nums">
                    {p.started ? p.score : "—"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
