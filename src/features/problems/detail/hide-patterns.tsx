"use client";

import { useCallback, useId, useSyncExternalStore } from "react";

import { PatternBadge } from "@/components/shared";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

const STORAGE_KEY = "mnemo:problems:hide-patterns";
const EVENT = "mnemo:hide-patterns-change";

function read(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** Pattern badges with a persisted "Hide patterns" toggle (for recognition practice). */
export function HidePatterns({ patterns }: { patterns: { id: string; slug: string; name: string }[] }) {
  const id = useId();
  const hidden = useSyncExternalStore(subscribe, read, () => false);
  const setHidden = useCallback((next: boolean) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
    } catch {
      // storage unavailable: the toggle just won't persist
    }
    window.dispatchEvent(new Event(EVENT));
  }, []);

  if (patterns.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <div className="flex items-center gap-2">
        <Switch id={id} checked={hidden} onCheckedChange={setHidden} size="sm" />
        <Label htmlFor={id} className="text-xs text-muted-foreground">
          Hide patterns
        </Label>
      </div>
      {hidden ? (
        <span className="text-xs text-muted-foreground" data-testid="patterns-hidden">
          {patterns.length === 1 ? "1 pattern hidden" : `${patterns.length} patterns hidden`}
        </span>
      ) : (
        <ul className="flex flex-wrap gap-1.5" aria-label="Patterns">
          {patterns.map((p) => (
            <li key={p.id}>
              <PatternBadge name={p.name} slug={p.slug} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
