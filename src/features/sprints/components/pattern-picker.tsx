"use client";

import { CheckIcon, SearchIcon } from "lucide-react";
import { useEffect, useId, useMemo, useState } from "react";

import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export type PickerPattern = { id: string; name: string; category: string };

export type PatternPickerProps = {
  patterns: PickerPattern[];
  /** Selected ids (single-select passes zero or one). */
  selected: string[];
  onToggle: (id: string) => void;
  disabled?: boolean;
  autoFocus?: boolean;
  /** Accessible name of the list. */
  label?: string;
  /** Multi-select shows check marks; single-select shows a filled row. */
  multiple?: boolean;
  className?: string;
};

/**
 * Searchable pattern list (combobox + listbox). Type to filter by name or category,
 * ↑/↓ to move, Enter to pick; click/tap works too.
 */
export function PatternPicker({
  patterns,
  selected,
  onToggle,
  disabled,
  autoFocus,
  label = "Patterns",
  multiple = false,
  className,
}: PatternPickerProps) {
  const listId = useId();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return patterns;
    return patterns.filter((p) => p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q));
  }, [patterns, query]);
  const activeIndex = filtered.length === 0 ? -1 : Math.min(active, filtered.length - 1);
  const activeId = activeIndex >= 0 ? `${listId}-${filtered[activeIndex].id}` : undefined;

  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView({ block: "nearest" });
  }, [activeId]);

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive(Math.min(activeIndex + 1, filtered.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive(Math.max(activeIndex - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (activeIndex >= 0) onToggle(filtered[activeIndex].id);
    } else if (e.key === "Escape" && query) {
      e.preventDefault();
      setQuery("");
      setActive(0);
    }
  }

  return (
    <div className={cn("space-y-2", className)}>
      <div className="relative">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          type="search"
          role="combobox"
          aria-expanded
          aria-controls={listId}
          aria-activedescendant={activeId}
          aria-label={`Filter ${label.toLowerCase()}`}
          placeholder="Filter patterns…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          disabled={disabled}
          autoFocus={autoFocus}
          autoComplete="off"
          className="pl-8"
        />
      </div>
      <ul
        id={listId}
        role="listbox"
        aria-label={label}
        aria-multiselectable={multiple || undefined}
        className="max-h-56 overflow-y-auto rounded-lg border p-1"
      >
        {filtered.length === 0 ? (
          <li className="px-2 py-3 text-center text-sm text-muted-foreground">No pattern matches “{query}”.</li>
        ) : (
          filtered.map((p, i) => {
            const isSelected = selected.includes(p.id);
            return (
              <li
                key={p.id}
                id={`${listId}-${p.id}`}
                role="option"
                aria-selected={isSelected}
                aria-disabled={disabled || undefined}
                onClick={() => !disabled && onToggle(p.id)}
                onMouseMove={() => i !== activeIndex && setActive(i)}
                className={cn(
                  "flex min-h-9 cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm select-none",
                  i === activeIndex && "bg-muted",
                  isSelected && !multiple && "bg-primary text-primary-foreground",
                  disabled && "cursor-not-allowed opacity-60",
                )}
              >
                {multiple ? (
                  <span
                    className={cn(
                      "flex size-4 shrink-0 items-center justify-center rounded border",
                      isSelected && "border-primary bg-primary text-primary-foreground",
                    )}
                    aria-hidden
                  >
                    {isSelected ? <CheckIcon className="size-3" /> : null}
                  </span>
                ) : null}
                <span className="min-w-0 flex-1 truncate">{p.name}</span>
                <span className={cn("shrink-0 text-xs", isSelected && !multiple ? "opacity-80" : "text-muted-foreground")}>
                  {p.category}
                </span>
              </li>
            );
          })
        )}
      </ul>
    </div>
  );
}
