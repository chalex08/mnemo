"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type { Difficulty } from "@/types";
import { PROBLEM_STATUSES, STATUS_LABELS, type ProblemStatus } from "../status";
import { DIFFICULTIES, listLabel, type ProblemFilters } from "./filters";

const ALL = "__all";

export type FilterOption = { value: string; label: string };

type FilterSelectProps = {
  label: string;
  allLabel: string;
  value: string | null;
  options: FilterOption[];
  onChange: (value: string | null) => void;
  className?: string;
};

function FilterSelect({ label, allLabel, value, options, onChange, className }: FilterSelectProps) {
  return (
    <Select value={value ?? ALL} onValueChange={(v) => onChange(v === ALL ? null : v)}>
      <SelectTrigger aria-label={label} className={cn("min-w-32", className)}>
        <SelectValue placeholder={allLabel} />
      </SelectTrigger>
      <SelectContent position="popper">
        <SelectItem value={ALL}>{allLabel}</SelectItem>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const DIFFICULTY_LABELS: Record<Difficulty, string> = { easy: "Easy", medium: "Medium", hard: "Hard" };

/** The narrowing filters (list, pattern, difficulty, status). Rendered inline on desktop and in a sheet on mobile. */
export function FilterControls({
  filters,
  lists,
  patterns,
  onChange,
  stacked = false,
}: {
  filters: ProblemFilters;
  lists: string[];
  patterns: FilterOption[];
  onChange: (patch: Partial<ProblemFilters>) => void;
  /** Full-width, one per line (mobile sheet). */
  stacked?: boolean;
}) {
  const itemClass = stacked ? "w-full" : undefined;
  return (
    <div className={cn("flex gap-2", stacked ? "flex-col" : "flex-wrap items-center")}>
      <FilterSelect
        label="List"
        allLabel="All lists"
        value={filters.list}
        options={lists.map((l) => ({ value: l, label: listLabel(l) }))}
        onChange={(list) => onChange({ list })}
        className={itemClass}
      />
      <FilterSelect
        label="Pattern"
        allLabel="All patterns"
        value={filters.pattern}
        options={patterns}
        onChange={(pattern) => onChange({ pattern })}
        className={itemClass}
      />
      <FilterSelect
        label="Difficulty"
        allLabel="Any difficulty"
        value={filters.difficulty}
        options={DIFFICULTIES.map((d) => ({ value: d, label: DIFFICULTY_LABELS[d] }))}
        onChange={(difficulty) => onChange({ difficulty: difficulty as Difficulty | null })}
        className={itemClass}
      />
      <FilterSelect
        label="Status"
        allLabel="Any status"
        value={filters.status}
        options={PROBLEM_STATUSES.map((s) => ({ value: s, label: STATUS_LABELS[s] }))}
        onChange={(status) => onChange({ status: status as ProblemStatus | null })}
        className={itemClass}
      />
    </div>
  );
}
