"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowDownIcon,
  ArrowUpDownIcon,
  ArrowUpIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  PuzzleIcon,
  SearchIcon,
  SearchXIcon,
  SlidersHorizontalIcon,
} from "lucide-react";

import { DifficultyBadge, EmptyState, LanguageSwitcher, PatternBadge } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { LANGUAGE_IDS, LANGUAGES, type Language } from "@/lib/language";
import { useLanguage } from "@/lib/use-language";
import { cn } from "@/lib/utils";
import type { ProblemListRow } from "../list-queries";
import { FilterControls, type FilterOption } from "./filter-controls";
import {
  activeFilterCount,
  applyProblemFilters,
  countDue,
  DEFAULT_FILTERS,
  filtersToQuery,
  LIST_LABELS,
  listLabel,
  SORT_KEYS,
  SORT_LABELS,
  type ProblemFilters,
  type SortKey,
} from "./filters";
import { RelativeTime } from "./relative-time";
import { OtherLanguageStatus, ProblemStatusBadge } from "./status-badge";

export const PAGE_SIZE = 50;

export type ProblemListProps = {
  rows: ProblemListRow[];
  /** Parsed from the page's searchParams. */
  initialFilters: ProblemFilters;
};

const otherLanguages = (lang: Language): Language[] => LANGUAGE_IDS.filter((l) => l !== lang);

/** Filterable, sortable, paginated problem list. Filters are mirrored into the URL. */
export function ProblemList({ rows, initialFilters }: ProblemListProps) {
  const { language: globalLanguage } = useLanguage();
  const [filters, setFilters] = useState<ProblemFilters>(initialFilters);
  const [page, setPage] = useState(1);
  const [sheetOpen, setSheetOpen] = useState(false);

  const language = filters.lang ?? globalLanguage;
  const others = otherLanguages(language);

  const update = (patch: Partial<ProblemFilters>) => {
    setFilters((f) => ({ ...f, ...patch }));
    setPage(1);
  };

  // Mirror filters into the URL (debounced for typing). The native History API integrates with
  // the Next router without a server round-trip, so the list never remounts or loses focus.
  const query = filtersToQuery(filters);
  useEffect(() => {
    const target = query ? `?${query}` : "";
    if (window.location.search === target || (!target && !window.location.search)) return;
    const id = window.setTimeout(() => {
      window.history.replaceState(window.history.state, "", `${window.location.pathname}${target}`);
    }, 250);
    return () => window.clearTimeout(id);
  }, [query]);

  const listOptions = useMemo(() => {
    const set = new Set(rows.flatMap((r) => r.lists));
    if (initialFilters.list) set.add(initialFilters.list);
    const known = Object.keys(LIST_LABELS);
    return [...set].sort((a, b) => {
      const ia = known.indexOf(a);
      const ib = known.indexOf(b);
      if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
      return a.localeCompare(b);
    });
  }, [rows, initialFilters.list]);

  const patternOptions = useMemo<FilterOption[]>(() => {
    const map = new Map<string, string>();
    for (const r of rows) for (const p of r.patterns) map.set(p.slug, p.name);
    if (initialFilters.pattern && !map.has(initialFilters.pattern)) map.set(initialFilters.pattern, initialFilters.pattern);
    return [...map].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
  }, [rows, initialFilters.pattern]);

  const filtered = useMemo(() => applyProblemFilters(rows, filters, language), [rows, filters, language]);
  const dueCount = useMemo(() => countDue(filtered, language), [filtered, language]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visible = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const filterCount = activeFilterCount(filters);
  const hasAnyFilter = filterCount > 0 || filters.q.trim() !== "";

  const clearFilters = () => update({ ...DEFAULT_FILTERS, lang: filters.lang, sort: filters.sort, dir: filters.dir });

  const toggleSort = (key: SortKey) =>
    update(filters.sort === key ? { dir: filters.dir === "asc" ? "desc" : "asc" } : { sort: key, dir: "asc" });

  if (rows.length === 0) {
    return (
      <EmptyState
        icon={PuzzleIcon}
        title="No problems yet"
        description="The problem set hasn't been seeded. Run npm run db:seed to load it."
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-0 flex-1 basis-56">
            <SearchIcon
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              type="search"
              value={filters.q}
              onChange={(e) => update({ q: e.target.value })}
              placeholder="Search problems…"
              aria-label="Search problems"
              className="pl-8"
              maxLength={100}
            />
          </div>
          <LanguageSwitcher
            variant="item"
            value={language}
            onChange={(lang) => update({ lang: lang === globalLanguage ? null : lang })}
          />
          <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
            <SheetTrigger asChild>
              <Button variant="outline" className="md:hidden">
                <SlidersHorizontalIcon data-icon="inline-start" aria-hidden />
                Filters
                {filterCount > 0 ? (
                  <Badge variant="secondary" className="ml-0.5 h-4 min-w-4 px-1">
                    {filterCount}
                  </Badge>
                ) : null}
              </Button>
            </SheetTrigger>
            <SheetContent side="bottom" className="max-h-[85svh] overflow-y-auto pb-[max(1rem,env(safe-area-inset-bottom))]">
              <SheetHeader>
                <SheetTitle>Filters</SheetTitle>
                <SheetDescription>
                  Status uses your {LANGUAGES[language].displayName} attempts.
                </SheetDescription>
              </SheetHeader>
              <div className="space-y-4 px-4">
                <FilterControls
                  filters={filters}
                  lists={listOptions}
                  patterns={patternOptions}
                  onChange={update}
                  stacked
                />
                <SortControl filters={filters} onChange={update} stacked />
                <div className="flex gap-2">
                  <Button variant="outline" className="flex-1" onClick={clearFilters} disabled={!hasAnyFilter}>
                    Clear
                  </Button>
                  <Button className="flex-1" onClick={() => setSheetOpen(false)}>
                    Show {filtered.length} {filtered.length === 1 ? "problem" : "problems"}
                  </Button>
                </div>
              </div>
            </SheetContent>
          </Sheet>
        </div>
        <div className="hidden flex-wrap items-center gap-2 md:flex">
          <FilterControls filters={filters} lists={listOptions} patterns={patternOptions} onChange={update} />
          <SortControl filters={filters} onChange={update} />
          {hasAnyFilter ? (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              Clear filters
            </Button>
          ) : null}
        </div>
      </div>

      <p className="text-sm text-muted-foreground" aria-live="polite" data-testid="problem-count">
        {filtered.length} of {rows.length} problems · {dueCount} due
      </p>

      {filtered.length === 0 ? (
        <EmptyState
          icon={SearchXIcon}
          title="No problems match"
          description="Try a different search or loosen the filters."
          action={
            <Button variant="outline" onClick={clearFilters}>
              Clear filters
            </Button>
          }
        />
      ) : (
        <>
          {/* Desktop / tablet: table */}
          <div className="hidden rounded-xl border md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <SortableHead label="Problem" sortKey="title" filters={filters} onSort={toggleSort} />
                  <SortableHead label="Difficulty" sortKey="difficulty" filters={filters} onSort={toggleSort} />
                  <TableHead className="hidden lg:table-cell">Patterns</TableHead>
                  <SortableHead label="Status" sortKey="status" filters={filters} onSort={toggleSort} />
                  <SortableHead label="Last attempted" sortKey="lastAttempted" filters={filters} onSort={toggleSort} />
                </TableRow>
              </TableHeader>
              <TableBody>
                {visible.map((r) => (
                  <TableRow key={r.id} data-testid="problem-row" data-slug={r.slug}>
                    <TableCell className="max-w-80 whitespace-normal">
                      <Link href={`/problems/${r.slug}`} className="font-medium hover:underline">
                        {r.title}
                      </Link>
                      <ListTags lists={r.lists} className="mt-1" />
                    </TableCell>
                    <TableCell>
                      <DifficultyBadge difficulty={r.difficulty} />
                    </TableCell>
                    <TableCell className="hidden whitespace-normal lg:table-cell">
                      <PatternBadges patterns={r.patterns} />
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col items-start gap-1">
                        <ProblemStatusBadge info={r.status[language]} />
                        {others.map((l) => (
                          <OtherLanguageStatus key={l} language={l} info={r.status[l]} />
                        ))}
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      <RelativeTime value={r.status[language].lastAttemptAt} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {/* Mobile: cards */}
          <ul className="space-y-2 md:hidden">
            {visible.map((r) => (
              <li
                key={r.id}
                data-testid="problem-row"
                data-slug={r.slug}
                className="space-y-2 rounded-xl border bg-card p-3 text-card-foreground"
              >
                <div className="flex items-start justify-between gap-2">
                  <Link href={`/problems/${r.slug}`} className="min-w-0 font-medium text-pretty hover:underline">
                    {r.title}
                  </Link>
                  <DifficultyBadge difficulty={r.difficulty} />
                </div>
                <PatternBadges patterns={r.patterns} />
                <ListTags lists={r.lists} />
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <ProblemStatusBadge info={r.status[language]} />
                    {others.map((l) => (
                      <OtherLanguageStatus key={l} language={l} info={r.status[l]} />
                    ))}
                  </div>
                  <RelativeTime value={r.status[language].lastAttemptAt} className="text-muted-foreground" />
                </div>
              </li>
            ))}
          </ul>

          {pageCount > 1 ? (
            <nav className="flex items-center justify-between gap-2" aria-label="Pagination">
              <Button variant="outline" size="sm" onClick={() => setPage(currentPage - 1)} disabled={currentPage <= 1}>
                <ChevronLeftIcon data-icon="inline-start" aria-hidden />
                Previous
              </Button>
              <span className="text-sm text-muted-foreground">
                Page {currentPage} of {pageCount}
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage(currentPage + 1)}
                disabled={currentPage >= pageCount}
              >
                Next
                <ChevronRightIcon data-icon="inline-end" aria-hidden />
              </Button>
            </nav>
          ) : null}
        </>
      )}
    </div>
  );
}

function PatternBadges({ patterns }: { patterns: ProblemListRow["patterns"] }) {
  if (patterns.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1">
      {patterns.map((p) => (
        <PatternBadge key={p.slug} name={p.name} slug={p.slug} />
      ))}
    </div>
  );
}

function ListTags({ lists, className }: { lists: string[]; className?: string }) {
  if (lists.length === 0) return null;
  return (
    <div className={cn("flex flex-wrap gap-1", className)}>
      {lists.map((l) => (
        <Badge key={l} variant="secondary" className="h-4 px-1.5 text-[0.65rem] font-normal">
          {listLabel(l)}
        </Badge>
      ))}
    </div>
  );
}

function SortableHead({
  label,
  sortKey,
  filters,
  onSort,
}: {
  label: string;
  sortKey: SortKey;
  filters: ProblemFilters;
  onSort: (key: SortKey) => void;
}) {
  const active = filters.sort === sortKey;
  const Icon = !active ? ArrowUpDownIcon : filters.dir === "asc" ? ArrowUpIcon : ArrowDownIcon;
  return (
    <TableHead aria-sort={active ? (filters.dir === "asc" ? "ascending" : "descending") : undefined}>
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={cn(
          "-mx-1 inline-flex items-center gap-1 rounded px-1 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
          active ? "text-foreground" : "text-muted-foreground",
        )}
      >
        {label}
        <Icon className="size-3.5" aria-hidden />
      </button>
    </TableHead>
  );
}

function SortControl({
  filters,
  onChange,
  stacked = false,
}: {
  filters: ProblemFilters;
  onChange: (patch: Partial<ProblemFilters>) => void;
  stacked?: boolean;
}) {
  const DirIcon = filters.dir === "asc" ? ArrowUpIcon : ArrowDownIcon;
  return (
    <div className={cn("flex items-center gap-2", stacked && "w-full")}>
      <Select value={filters.sort} onValueChange={(v) => onChange({ sort: v as SortKey })}>
        <SelectTrigger aria-label="Sort by" className={cn("min-w-36", stacked && "flex-1")}>
          <span className="text-muted-foreground">Sort:</span>
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper">
          {SORT_KEYS.map((k) => (
            <SelectItem key={k} value={k}>
              {SORT_LABELS[k]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button
        variant="outline"
        size="icon"
        onClick={() => onChange({ dir: filters.dir === "asc" ? "desc" : "asc" })}
        aria-label={filters.dir === "asc" ? "Sort descending" : "Sort ascending"}
      >
        <DirIcon aria-hidden />
      </Button>
    </div>
  );
}
