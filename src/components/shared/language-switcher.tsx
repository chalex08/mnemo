"use client";

import { LANGUAGE_IDS, LANGUAGES, type Language } from "@/lib/language";
import { useLanguage } from "@/lib/use-language";
import { cn } from "@/lib/utils";

type CommonProps = {
  /** "sm" fits toolbars and the mobile top bar. Default "default". */
  size?: "sm" | "default";
  className?: string;
};

export type LanguageSwitcherProps =
  | (CommonProps & {
      /**
       * Bound to the user's global language via `useLanguage()`; changes are
       * saved to their settings. This is the default.
       */
      variant?: "global";
    })
  | (CommonProps & {
      /**
       * Controlled, local switch (e.g. "show this item in Python 3"). Does not
       * persist anything. Callers usually seed `value` from `useLanguage().language`.
       */
      variant: "item";
      value: Language;
      onChange: (language: Language) => void;
      /** Only offer these languages (default: all). */
      languages?: readonly Language[];
      /** Accessible name of the group (default "Language"). */
      label?: string;
    });

/**
 * Segmented "C++ | Python 3 | Python 2" control.
 *
 * @example
 * <LanguageSwitcher />                                    // global, persists
 * <LanguageSwitcher variant="item" value={lang} onChange={setLang} />
 */
export function LanguageSwitcher(props: LanguageSwitcherProps) {
  if (props.variant === "item") {
    return (
      <SegmentedLanguageControl
        value={props.value}
        onChange={props.onChange}
        languages={props.languages}
        label={props.label}
        size={props.size}
        className={props.className}
      />
    );
  }
  return <GlobalLanguageSwitcher size={props.size} className={props.className} />;
}

function GlobalLanguageSwitcher(props: CommonProps) {
  const { language, setLanguage, isPending } = useLanguage();
  return (
    <SegmentedLanguageControl
      {...props}
      value={language}
      onChange={setLanguage}
      busy={isPending}
      label="Preferred language"
    />
  );
}

function SegmentedLanguageControl({
  value,
  onChange,
  size = "default",
  busy = false,
  label = "Language",
  languages = LANGUAGE_IDS,
  className,
}: CommonProps & {
  value: Language;
  onChange: (language: Language) => void;
  busy?: boolean;
  label?: string;
  languages?: readonly Language[];
}) {
  return (
    <div
      role="group"
      aria-label={label}
      aria-busy={busy || undefined}
      className={cn(
        "inline-flex shrink-0 items-center rounded-lg border bg-muted/60 p-0.5",
        size === "sm" ? "h-7" : "h-8",
        className,
      )}
    >
      {languages.map((id) => {
        const selected = id === value;
        return (
          <button
            key={id}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(id)}
            className={cn(
              "h-full rounded-md font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
              size === "sm" ? "px-2 text-xs" : "px-2.5 text-sm",
              selected
                ? "bg-background text-foreground shadow-sm dark:bg-accent"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {LANGUAGES[id].displayName}
          </button>
        );
      })}
    </div>
  );
}
