"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { LayoutGridIcon, ListIcon, ShapesIcon } from "lucide-react";

import { EmptyState } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { LANGUAGE_IDS, LANGUAGES } from "@/lib/language";
import { useLanguage } from "@/lib/use-language";
import { cn } from "@/lib/utils";
import type { PatternListItem } from "../queries";
import { MasteryPill } from "./mastery-pill";

const ALL = "__all";

export function PatternBrowser({ patterns, initialCategory }: { patterns: PatternListItem[]; initialCategory?: string }) {
  const { language } = useLanguage();
  const categories = useMemo(() => [...new Set(patterns.map((p) => p.category))], [patterns]);
  const [category, setCategory] = useState(
    initialCategory && categories.includes(initialCategory) ? initialCategory : ALL,
  );
  const [view, setView] = useState<"grid" | "list">("grid");

  const visible = category === ALL ? patterns : patterns.filter((p) => p.category === category);
  const masteredCount = patterns.filter((p) => p.pattern[language].mastered).length;

  if (patterns.length === 0) {
    return <EmptyState icon={ShapesIcon} title="No patterns yet" description="Run npm run db:seed to load content." />;
  }

  // Learning-order position is the index in the full (ordered) list.
  const position = new Map(patterns.map((p, i) => [p.id, i + 1]));

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div role="group" aria-label="Filter by category" className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
          {[ALL, ...categories].map((c) => (
            <Button
              key={c}
              size="sm"
              variant={category === c ? "default" : "outline"}
              aria-pressed={category === c}
              onClick={() => setCategory(c)}
              className="shrink-0"
            >
              {c === ALL ? "All" : c}
            </Button>
          ))}
        </div>
        <div className="flex items-center justify-between gap-3 sm:justify-end">
          <p className="text-sm text-muted-foreground" data-testid="mastered-count">
            {masteredCount}/{patterns.length} patterns mastered in {LANGUAGES[language].displayName}
          </p>
          <div className="flex gap-1" role="group" aria-label="Layout">
            <Button
              size="icon-sm"
              variant={view === "grid" ? "secondary" : "ghost"}
              aria-pressed={view === "grid"}
              aria-label="Grid view"
              onClick={() => setView("grid")}
            >
              <LayoutGridIcon />
            </Button>
            <Button
              size="icon-sm"
              variant={view === "list" ? "secondary" : "ghost"}
              aria-pressed={view === "list"}
              aria-label="List view"
              onClick={() => setView("list")}
            >
              <ListIcon />
            </Button>
          </div>
        </div>
      </div>

      <ul className={cn(view === "grid" ? "grid gap-3 sm:grid-cols-2 xl:grid-cols-3" : "divide-y rounded-xl border")}>
        {visible.map((p) => (
          <li key={p.id} data-testid="pattern-item">
            <Link
              href={`/patterns/${p.slug}`}
              className={cn(
                "group flex h-full flex-col gap-2 transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                view === "grid"
                  ? "rounded-xl border bg-card p-4 hover:border-primary/40 hover:bg-accent/30"
                  : "p-3 hover:bg-accent/30 sm:flex-row sm:items-center sm:gap-4",
              )}
            >
              <div className={cn("min-w-0 flex-1 space-y-1", view === "list" && "sm:space-y-0.5")}>
                <div className="flex items-baseline gap-2">
                  <span className="font-mono text-xs text-muted-foreground tabular-nums">
                    {String(position.get(p.id)).padStart(2, "0")}
                  </span>
                  <h2 className="font-medium group-hover:text-primary">{p.name}</h2>
                </div>
                <p className={cn("text-sm text-muted-foreground", view === "grid" ? "line-clamp-2" : "line-clamp-1")}>
                  {p.summary}
                </p>
              </div>
              <div className={cn("flex flex-wrap items-center gap-1.5", view === "grid" && "mt-auto pt-1")}>
                <Badge
                  variant={p.pattern[language].mastered ? "default" : "outline"}
                  title="Pattern mastery: template, problems and recognition (mastered at 80)"
                  data-testid="pattern-score"
                >
                  {p.pattern[language].mastered
                    ? "Mastered"
                    : p.pattern[language].started
                      ? `${p.pattern[language].score}/100`
                      : "—"}
                </Badge>
                {LANGUAGE_IDS.map((l) => (
                  <MasteryPill key={l} language={l} level={p.mastery[l]} compact={view === "list"} />
                ))}
                <Badge variant="secondary" className="ml-auto sm:ml-0">
                  {p.problemCount} {p.problemCount === 1 ? "problem" : "problems"}
                </Badge>
                {view === "grid" ? (
                  <Badge variant="outline" className="text-muted-foreground">
                    {p.category}
                  </Badge>
                ) : null}
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
