"use client";

import { useId, useMemo, useState } from "react";
import { SearchIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

import type { PatternOption } from "../types";

export type PatternPickerProps = {
  patterns: PatternOption[];
  /** Called with the chosen pattern id, or null for "I don't know". */
  onPick: (patternId: string | null) => void;
  disabled?: boolean;
  inputRef?: React.Ref<HTMLInputElement>;
  /** Extra buttons rendered next to "I don't know" (e.g. Skip). */
  actions?: React.ReactNode;
  className?: string;
};

/** Ranks patterns by name: prefix matches first, then word-prefix, then substring. */
export function filterPatterns(patterns: PatternOption[], query: string): PatternOption[] {
  const q = query.trim().toLowerCase();
  if (!q) return patterns;
  const scored: { p: PatternOption; score: number; index: number }[] = [];
  patterns.forEach((p, index) => {
    const name = p.name.toLowerCase();
    let score = -1;
    if (name.startsWith(q)) score = 0;
    else if (name.split(/[\s\-/&]+/).some((w) => w.startsWith(q))) score = 1;
    else if (name.includes(q) || p.slug.includes(q)) score = 2;
    if (score >= 0) scored.push({ p, score, index });
  });
  return scored.sort((a, b) => a.score - b.score || a.index - b.index).map((s) => s.p);
}

/**
 * Searchable pattern list for recognition reviews. Type to filter, Enter picks the highlighted
 * (top) match, ↑/↓ move the highlight, or click a result.
 */
export function PatternPicker({ patterns, onPick, disabled, inputRef, actions, className }: PatternPickerProps) {
  const [query, setQuery] = useState("");
  const [highlight, setHighlight] = useState(0);
  const listId = useId();
  const results = useMemo(() => filterPatterns(patterns, query), [patterns, query]);
  const active = Math.min(highlight, Math.max(0, results.length - 1));

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;
    if (event.key === "Enter") {
      event.preventDefault();
      const choice = results[active];
      if (choice) onPick(choice.id);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      setHighlight(Math.min(active + 1, results.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setHighlight(Math.max(active - 1, 0));
    } else if (event.key === "Escape") {
      setQuery("");
      setHighlight(0);
    }
  };

  return (
    <div className={cn("space-y-2", className)}>
      <div className="relative">
        <SearchIcon
          className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <Input
          ref={inputRef}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setHighlight(0);
          }}
          onKeyDown={onKeyDown}
          disabled={disabled}
          placeholder="Which pattern? Type to search…"
          aria-label="Search patterns"
          aria-controls={listId}
          aria-activedescendant={results[active] ? `${listId}-${results[active].id}` : undefined}
          autoComplete="off"
          className="h-10 pl-8"
        />
        <kbd className="pointer-events-none absolute top-1/2 right-2 hidden -translate-y-1/2 rounded border px-1 font-mono text-[0.65rem] leading-4 text-muted-foreground sm:inline">
          Enter
        </kbd>
      </div>
      <div
        id={listId}
        role="listbox"
        aria-label="Patterns"
        className="max-h-56 overflow-y-auto rounded-lg border p-1"
      >
        {results.length === 0 ? (
          <p className="px-2 py-3 text-center text-sm text-muted-foreground">No pattern matches “{query}”.</p>
        ) : (
          results.map((p, index) => (
            <button
              key={p.id}
              id={`${listId}-${p.id}`}
              type="button"
              role="option"
              aria-selected={index === active}
              disabled={disabled}
              onClick={() => onPick(p.id)}
              onMouseEnter={() => setHighlight(index)}
              className={cn(
                "flex min-h-10 w-full items-center rounded-md px-2 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-50",
                index === active ? "bg-accent text-accent-foreground" : "hover:bg-muted",
              )}
            >
              {p.name}
            </button>
          ))
        )}
      </div>
      <div className="flex justify-end gap-1">
        {actions}
        <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => onPick(null)}>
          I don&apos;t know
        </Button>
      </div>
    </div>
  );
}
