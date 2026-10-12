"use client";

import { useState } from "react";
import { LANGUAGE_IDS, LANGUAGES, type Language } from "@/lib/language";
import { cn } from "@/lib/utils";

/** C++ / Python 3 / Python 2 segmented control. Submits as a hidden input named `name`. */
export function LanguageSegmented({
  name = "preferredLanguage",
  defaultValue,
  onChange,
}: {
  name?: string;
  defaultValue: Language;
  onChange?: (language: Language) => void;
}) {
  const [value, setValue] = useState<Language>(defaultValue);
  return (
    <div role="radiogroup" aria-label="Preferred language" className="inline-flex rounded-lg border bg-muted/40 p-1">
      <input type="hidden" name={name} value={value} />
      {LANGUAGE_IDS.map((id) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={value === id}
          onClick={() => {
            setValue(id);
            onChange?.(id);
          }}
          className={cn(
            "min-w-20 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
            value === id ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {LANGUAGES[id].displayName}
        </button>
      ))}
    </div>
  );
}
