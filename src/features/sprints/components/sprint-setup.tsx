"use client";

import { InfoIcon, ZapIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

import {
  DEFAULT_TIME_LIMIT,
  SPRINT_LENGTHS,
  SPRINT_TIME_LIMITS,
  type SprintLength,
  type SprintScope,
  type SprintTimeLimit,
} from "../core";
import { PatternPicker } from "./pattern-picker";

export type SetupPattern = { id: string; name: string; category: string; itemCount: number };

export type SprintConfig = {
  length: SprintLength;
  scope: SprintScope;
  patternIds: string[];
  timeLimitSeconds: SprintTimeLimit;
};

const SCOPES: Array<{ value: SprintScope; label: string; hint: string }> = [
  { value: "all", label: "All patterns", hint: "Random items from every pattern." },
  { value: "patterns", label: "Specific patterns", hint: "Only the patterns you pick." },
  { value: "weakest", label: "My weakest", hint: "Your lowest-accuracy patterns, then the least practised." },
];

/** Sprint start form: length, scope (+ pattern multi-select) and time per item. */
export function SprintSetup({
  patterns,
  totalItems,
  pending,
  onStart,
}: {
  /** Patterns that have at least one recognition item. */
  patterns: SetupPattern[];
  totalItems: number;
  pending: boolean;
  onStart: (config: SprintConfig) => void;
}) {
  const [length, setLength] = useState<SprintLength>(10);
  const [scope, setScope] = useState<SprintScope>("all");
  const [patternIds, setPatternIds] = useState<string[]>([]);
  const [timeLimit, setTimeLimit] = useState<SprintTimeLimit>(DEFAULT_TIME_LIMIT);

  const available =
    scope === "patterns"
      ? patterns.filter((p) => patternIds.includes(p.id)).reduce((s, p) => s + p.itemCount, 0)
      : totalItems;
  const canStart = !pending && available > 0 && (scope !== "patterns" || patternIds.length > 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ZapIcon className="size-4 text-primary" aria-hidden />
          New sprint
        </CardTitle>
        <CardDescription>
          Read a scenario, name the pattern and its target time complexity before the clock runs out.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <Choice
          label="Length"
          options={SPRINT_LENGTHS.map((n) => ({ value: n, label: `${n} items` }))}
          value={length}
          onChange={setLength}
        />

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Scope</legend>
          <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Scope">
            {SCOPES.map((s) => (
              <button
                key={s.value}
                type="button"
                role="radio"
                aria-checked={scope === s.value}
                onClick={() => setScope(s.value)}
                className={cn(
                  "rounded-lg border p-3 text-left text-sm transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
                  scope === s.value && "border-primary bg-primary/10 hover:bg-primary/15",
                )}
              >
                <div className="font-medium">{s.label}</div>
                <div className="mt-0.5 text-xs text-muted-foreground">{s.hint}</div>
              </button>
            ))}
          </div>
          {scope === "patterns" ? (
            <div className="space-y-1 pt-1">
              <PatternPicker
                multiple
                label="Sprint patterns"
                patterns={patterns}
                selected={patternIds}
                onToggle={(id) =>
                  setPatternIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]))
                }
              />
              <p className="text-xs text-muted-foreground">
                {patternIds.length === 0 ? "Pick one or more patterns." : `${patternIds.length} selected · ${available} items`}
              </p>
            </div>
          ) : null}
        </fieldset>

        <Choice
          label="Time per item"
          options={SPRINT_TIME_LIMITS.map((s) => ({ value: s, label: `${s}s` }))}
          value={timeLimit}
          onChange={setTimeLimit}
        />

        {available > 0 && available < length ? (
          <p className="flex items-start gap-2 rounded-lg bg-muted p-3 text-sm text-muted-foreground" role="note">
            <InfoIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
            Only {available} recognition {available === 1 ? "item is" : "items are"} available
            {scope === "weakest" ? " at most" : ""}, so this sprint will be capped at {available}.
          </p>
        ) : null}

        <Button
          className="w-full sm:w-auto"
          size="lg"
          disabled={!canStart}
          onClick={() => onStart({ length, scope, patternIds: scope === "patterns" ? patternIds : [], timeLimitSeconds: timeLimit })}
        >
          {pending ? "Starting…" : "Start sprint"}
        </Button>
      </CardContent>
    </Card>
  );
}

function Choice<T extends number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{label}</legend>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <Button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={value === o.value}
            variant={value === o.value ? "default" : "outline"}
            onClick={() => onChange(o.value)}
          >
            {o.label}
          </Button>
        ))}
      </div>
    </fieldset>
  );
}
