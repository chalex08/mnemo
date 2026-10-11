import Link from "next/link";
import { DumbbellIcon, TrophyIcon } from "lucide-react";

import { EmptyState, LanguageBadge } from "@/components/shared";
import { Button } from "@/components/ui/button";
import type { MasteryView, PatternMastery } from "@/features/dashboard/types";
import type { Language } from "@/lib/language";

import { masteryTooltip } from "./format";
import { ProgressBar } from "./stat-card";

export type WeakestPatternsProps = {
  patterns: PatternMastery[];
  view: MasteryView;
  /** Language used for drill links in the combined view. */
  preferredLanguage: Language;
  /** Whether there are any patterns at all (to pick the right empty state). */
  hasPatterns: boolean;
};

/** The weakest patterns in the current view, with practise links. Server-safe. */
export function WeakestPatterns({ patterns, view, preferredLanguage, hasPatterns }: WeakestPatternsProps) {
  if (patterns.length === 0) {
    return hasPatterns ? (
      <EmptyState
        icon={TrophyIcon}
        title="Everything mastered"
        description="Every pattern in this view scores 80 or more. Keep reviewing to stay sharp."
        className="py-8"
      />
    ) : (
      <EmptyState icon={DumbbellIcon} title="No patterns yet" className="py-8" />
    );
  }

  const drillLanguage: Language = view === "combined" ? preferredLanguage : view;
  return (
    <ol className="space-y-3">
      {patterns.map((p) => (
        <li key={p.patternId} className="space-y-1.5">
          <div className="flex items-baseline justify-between gap-2">
            <Link
              href={`/patterns/${p.slug}`}
              className="min-w-0 truncate text-sm font-medium hover:underline"
              title={masteryTooltip(p.components)}
            >
              {p.name}
            </Link>
            <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{p.score} / 100</span>
          </div>
          <ProgressBar value={p.score / 100} label={`${p.name} mastery`} barClassName="bg-primary/80" />
          <div className="flex flex-wrap items-center gap-1.5">
            <Button asChild size="xs" variant="secondary">
              <Link
                href={`/drills?pattern=${encodeURIComponent(p.slug)}&language=${drillLanguage}`}
                aria-label={`Practise ${p.name} drills`}
              >
                Drill
                {view === "combined" ? <LanguageBadge language={drillLanguage} className="h-4 px-1.5" /> : null}
              </Link>
            </Button>
            <Button asChild size="xs" variant="ghost">
              <Link href={`/patterns/${p.slug}`} aria-label={`Review the ${p.name} template`}>
                Review template
              </Link>
            </Button>
          </div>
        </li>
      ))}
    </ol>
  );
}
