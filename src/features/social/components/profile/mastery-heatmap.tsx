"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { PatternBadge } from "@/components/shared";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LANGUAGE_IDS, LANGUAGES } from "@/lib/language";
import { useLanguage } from "@/lib/use-language";
import { cn } from "@/lib/utils";
import { masteredByThemNotMe, type MasteryView, type PatternMastery } from "../../mastery-core";

export type MasteryHeatmapProps = {
  /** The profile owner's mastery. */
  mastery: PatternMastery[];
  ownerName: string;
  /** The viewer's mastery — pass on someone else's profile to enable "Compare with me". */
  viewerMastery?: PatternMastery[];
};

const VIEWS: { value: MasteryView; label: string }[] = [
  ...LANGUAGE_IDS.map((l) => ({ value: l, label: LANGUAGES[l].displayName })),
  { value: "combined", label: "Combined" },
];

function cellStyle(score: number): React.CSSProperties {
  if (score <= 0) return {};
  const pct = Math.round(20 + score * 80);
  return { backgroundColor: `color-mix(in oklch, var(--success) ${pct}%, transparent)` };
}

function pct(score: number) {
  return `${Math.round(score * 100)}%`;
}

function groupByCategory(list: PatternMastery[]) {
  const groups = new Map<string, PatternMastery[]>();
  for (const m of list) {
    const g = groups.get(m.category);
    if (g) g.push(m);
    else groups.set(m.category, [m]);
  }
  return [...groups];
}

/** Pattern × language mastery grid, optionally overlaid with the viewer's own (left: owner, right: you). */
export function MasteryHeatmap({ mastery, ownerName, viewerMastery }: MasteryHeatmapProps) {
  const { language } = useLanguage();
  const [view, setView] = useState<MasteryView>(language);
  const [compare, setCompare] = useState(false);
  const comparing = compare && !!viewerMastery;

  const mine = useMemo(() => new Map((viewerMastery ?? []).map((m) => [m.patternId, m])), [viewerMastery]);
  const groups = useMemo(() => groupByCategory(mastery), [mastery]);
  const gap = useMemo(
    () => (viewerMastery ? masteredByThemNotMe(mastery, viewerMastery, view) : []),
    [mastery, viewerMastery, view],
  );

  if (mastery.length === 0) {
    return <p className="text-sm text-muted-foreground">No patterns yet.</p>;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs value={view} onValueChange={(v) => setView(v as MasteryView)}>
          <TabsList aria-label="Mastery language">
            {VIEWS.map((v) => (
              <TabsTrigger key={v.value} value={v.value}>
                {v.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        {viewerMastery ? (
          <div className="flex items-center gap-2">
            <Switch id="compare-mastery" checked={compare} onCheckedChange={setCompare} />
            <Label htmlFor="compare-mastery">Compare with me</Label>
          </div>
        ) : null}
      </div>

      <div className="space-y-3" data-testid="mastery-heatmap">
        {groups.map(([category, items]) => (
          <div key={category} className="space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground">{category}</p>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-1.5">
              {items.map((m) => {
                const theirs = m[view];
                const me = mine.get(m.patternId)?.[view] ?? 0;
                const label = comparing
                  ? `${m.name}: ${ownerName} ${pct(theirs)}, you ${pct(me)}`
                  : `${m.name}: ${pct(theirs)}${m.mastered[view] ? " (mastered)" : ""}`;
                return (
                  <Link
                    key={m.patternId}
                    href={`/patterns/${m.slug}`}
                    title={label}
                    aria-label={label}
                    className={cn(
                      "relative flex h-12 overflow-hidden rounded-md border bg-muted/40 text-[11px] leading-tight hover:ring-2 hover:ring-ring/50",
                      m.mastered[view] && !comparing && "border-success",
                    )}
                  >
                    {comparing ? (
                      <>
                        <span className="flex-1" style={cellStyle(theirs)} />
                        <span className="flex-1 border-l border-dashed" style={cellStyle(me)} />
                      </>
                    ) : (
                      <span className="flex-1" style={cellStyle(theirs)} />
                    )}
                    <span className="absolute inset-0 p-1">
                      {/* Clamp an inner span: on the padded box a third line would show below the ellipsis. */}
                      <span className="line-clamp-2 font-medium break-words text-foreground">{m.name}</span>
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
        <span className="flex items-center gap-1">
          <span className="size-3 rounded-sm border bg-muted/40" /> 0%
        </span>
        <span className="flex items-center gap-1">
          <span className="size-3 rounded-sm" style={cellStyle(0.5)} /> 50%
        </span>
        <span className="flex items-center gap-1">
          <span className="size-3 rounded-sm" style={cellStyle(1)} /> mastered
        </span>
        {comparing ? <span>Left half: {ownerName} · right half: you</span> : null}
      </div>

      {comparing ? (
        <div className="space-y-2 rounded-lg border p-3">
          <p className="text-sm font-medium">
            {ownerName} has mastered {gap.length === 0 ? "nothing" : gap.length === 1 ? "1 pattern" : `${gap.length} patterns`} you
            haven&apos;t{view === "combined" ? "" : ` in ${VIEWS.find((v) => v.value === view)?.label}`}
          </p>
          {gap.length > 0 ? (
            <div className="flex flex-wrap gap-1.5" data-testid="mastery-gap">
              {gap.map((m) => (
                <PatternBadge key={m.patternId} name={m.name} slug={m.slug} />
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
