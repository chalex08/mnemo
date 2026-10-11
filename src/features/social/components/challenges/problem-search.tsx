"use client";

import { useEffect, useState } from "react";
import { SearchIcon, XIcon } from "lucide-react";

import { DifficultyBadge } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { searchProblems } from "../../actions/challenges";
import type { ChallengeProblem } from "../../challenges";

/** Debounced problem picker (title/slug search) for the "New challenge" dialog. */
export function ProblemSearch({
  value,
  onChange,
}: {
  value: ChallengeProblem | null;
  onChange: (problem: ChallengeProblem | null) => void;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ChallengeProblem[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const q = query.trim();
    if (!q) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      setLoading(true);
      searchProblems(q)
        .then((rows) => {
          if (!cancelled) setResults(rows);
        })
        .catch(() => {
          if (!cancelled) setResults([]);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  if (value) {
    return (
      <div className="grid gap-2">
        <span className="text-sm font-medium">Problem</span>
        <div className="flex items-center gap-2 rounded-lg border px-3 py-2">
          <span className="min-w-0 flex-1 truncate font-medium">{value.title}</span>
          <DifficultyBadge difficulty={value.difficulty} />
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Change problem" onClick={() => onChange(null)}>
            <XIcon />
          </Button>
        </div>
      </div>
    );
  }

  const showResults = query.trim().length > 0;
  return (
    <div className="grid gap-2">
      <Label htmlFor="challenge-problem-search">Problem</Label>
      <div className="relative">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          id="challenge-problem-search"
          type="search"
          autoComplete="off"
          placeholder="Search problems by title"
          className="pl-8"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      {showResults ? (
        <ul className="grid max-h-48 gap-1 overflow-y-auto" aria-label="Problem results" aria-busy={loading || undefined}>
          {results.length === 0 ? (
            <li className="px-2 py-1.5 text-sm text-muted-foreground">{loading ? "Searching…" : "No problems found"}</li>
          ) : (
            results.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => onChange(p)}
                  className="flex w-full items-center gap-2 rounded-lg border px-2 py-1.5 text-left hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  <span className="min-w-0 flex-1 truncate">{p.title}</span>
                  <DifficultyBadge difficulty={p.difficulty} />
                </button>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}
