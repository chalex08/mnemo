"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { XIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { LANGUAGE_IDS, LANGUAGES } from "@/lib/language";
import { cn } from "@/lib/utils";
import { MISTAKE_CATEGORIES, MISTAKE_CATEGORY_LABELS } from "../categories";
import { hasActiveFilters, mistakesHref, type MistakeFilters as Filters } from "../filters";

const ALL = "all";

export type MistakeFiltersProps = {
  filters: Filters;
  patterns: { slug: string; name: string }[];
  className?: string;
};

/** Category / pattern / language filters, kept in the URL (page resets to 1). Stacks on phones. */
export function MistakeFilters({ filters, patterns, className }: MistakeFiltersProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function update(patch: Partial<Filters>) {
    const next = { ...filters, ...patch, page: 1 };
    startTransition(() => router.push(mistakesHref(next), { scroll: false }));
  }

  return (
    <div
      className={cn(
        "grid grid-cols-1 gap-3 sm:grid-cols-[repeat(3,minmax(0,12rem))_auto] sm:items-end",
        pending && "opacity-70",
        className,
      )}
      aria-busy={pending}
    >
      <div className="grid gap-1.5">
        <Label htmlFor="mistake-filter-category" className="text-xs text-muted-foreground">
          Category
        </Label>
        <Select
          value={filters.category ?? ALL}
          onValueChange={(v) => update({ category: v === ALL ? null : (v as Filters["category"]) })}
        >
          <SelectTrigger id="mistake-filter-category" className="w-full" size="sm">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All categories</SelectItem>
            {MISTAKE_CATEGORIES.map((c) => (
              <SelectItem key={c} value={c}>
                {MISTAKE_CATEGORY_LABELS[c]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="mistake-filter-pattern" className="text-xs text-muted-foreground">
          Pattern
        </Label>
        <Select value={filters.pattern ?? ALL} onValueChange={(v) => update({ pattern: v === ALL ? null : v })}>
          <SelectTrigger id="mistake-filter-pattern" className="w-full" size="sm">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All patterns</SelectItem>
            {patterns.map((p) => (
              <SelectItem key={p.slug} value={p.slug}>
                {p.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="mistake-filter-language" className="text-xs text-muted-foreground">
          Language
        </Label>
        <Select
          value={filters.language ?? ALL}
          onValueChange={(v) => update({ language: v === ALL ? null : (v as Filters["language"]) })}
        >
          <SelectTrigger id="mistake-filter-language" className="w-full" size="sm">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All languages</SelectItem>
            {LANGUAGE_IDS.map((l) => (
              <SelectItem key={l} value={l}>
                {LANGUAGES[l].displayName}
              </SelectItem>
            ))}
            <SelectItem value="none">Unspecified</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {hasActiveFilters(filters) ? (
        <Button
          variant="ghost"
          size="sm"
          className="justify-self-start"
          onClick={() => update({ category: null, pattern: null, language: null })}
        >
          <XIcon data-icon="inline-start" aria-hidden />
          Clear filters
        </Button>
      ) : null}
    </div>
  );
}
