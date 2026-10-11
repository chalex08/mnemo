"use client";

import { useEffect, useEffectEvent } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { DrillRating, ReviewRating } from "@/types";

type RatingOption<R extends string> = {
  value: R;
  label: string;
  /** Tailwind classes for the tinted button. */
  className: string;
};

const TONE = {
  bad: "border-destructive/30 dark:border-destructive/30 bg-destructive/10 text-destructive hover:bg-destructive/20 hover:text-destructive dark:bg-destructive/10 dark:hover:bg-destructive/20",
  meh: "border-warning/40 dark:border-warning/40 bg-warning/10 text-warning-foreground hover:bg-warning/20 hover:text-warning-foreground dark:bg-warning/10 dark:text-warning dark:hover:bg-warning/20 dark:hover:text-warning",
  ok: "border-primary/30 dark:border-primary/30 bg-primary/10 text-primary hover:bg-primary/20 hover:text-primary dark:bg-primary/10 dark:hover:bg-primary/20",
  great: "border-success/30 dark:border-success/30 bg-success/10 text-success hover:bg-success/20 hover:text-success dark:bg-success/10 dark:hover:bg-success/20",
} as const;

/** FSRS ratings, worst to best. Order defines the 1–4 hotkeys. */
export const FSRS_RATING_OPTIONS: readonly RatingOption<ReviewRating>[] = [
  { value: "again", label: "Again", className: TONE.bad },
  { value: "hard", label: "Hard", className: TONE.meh },
  { value: "good", label: "Good", className: TONE.ok },
  { value: "easy", label: "Easy", className: TONE.great },
];

/** Template-drill ratings, worst to best. Order defines the 1–3 hotkeys. */
export const DRILL_RATING_OPTIONS: readonly RatingOption<DrillRating>[] = [
  { value: "forgot", label: "Forgot", className: TONE.bad },
  { value: "minor_slip", label: "Minor slip", className: TONE.meh },
  { value: "perfect", label: "Perfect", className: TONE.great },
];

type CommonProps = {
  /** Disable all buttons (and hotkeys), e.g. while the rating is being saved. */
  disabled?: boolean;
  /**
   * Opt-in keyboard shortcuts: keys 1–4 (FSRS) or 1–3 (drill), in display order.
   * Ignored while focus is in an input, textarea, select, contenteditable or
   * the code editor, and when a modifier key is held.
   */
  hotkeys?: boolean;
  className?: string;
};

export type RatingButtonsProps =
  | (CommonProps & {
      /** FSRS review ratings: Again / Hard / Good / Easy. Default. */
      variant?: "fsrs";
      onRate: (rating: ReviewRating) => void;
      /** Optional next-interval hint under each button, e.g. `{ good: "3d", easy: "8d" }`. */
      intervals?: Partial<Record<ReviewRating, string>>;
    })
  | (CommonProps & {
      /** Template-drill self assessment: Forgot / Minor slip / Perfect. */
      variant: "drill";
      onRate: (rating: DrillRating) => void;
      intervals?: Partial<Record<DrillRating, string>>;
    });

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target.closest(".monaco-editor")) return true;
  return ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

/**
 * Row of self-rating buttons for reviews ("fsrs") or template drills ("drill").
 *
 * @example
 * <RatingButtons onRate={(r) => submitReview(r)} intervals={{ again: "1m", good: "2d" }} hotkeys />
 * <RatingButtons variant="drill" onRate={(r) => saveDrill(r)} disabled={isSaving} />
 */
export function RatingButtons(props: RatingButtonsProps) {
  const { disabled = false, hotkeys = false, className } = props;
  const options: readonly RatingOption<string>[] =
    props.variant === "drill" ? DRILL_RATING_OPTIONS : FSRS_RATING_OPTIONS;
  const intervals = (props.intervals ?? {}) as Partial<Record<string, string>>;

  const rate = (value: string) => {
    // `value` always comes from the options list matching `props.variant`.
    (props.onRate as (rating: string) => void)(value);
  };

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (disabled || event.repeat) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (isTypingTarget(event.target)) return;
    const index = Number.parseInt(event.key, 10) - 1;
    const option = options[index];
    if (!option) return;
    event.preventDefault();
    rate(option.value);
  });

  useEffect(() => {
    if (!hotkeys) return;
    const handler = (event: KeyboardEvent) => onKeyDown(event);
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [hotkeys]);

  return (
    <div
      role="group"
      aria-label="Rate your recall"
      className={cn(
        "grid gap-2",
        options.length === 4 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3",
        className,
      )}
    >
      {options.map((option, index) => {
        const hint = intervals[option.value];
        return (
          <Button
            key={option.value}
            type="button"
            variant="outline"
            disabled={disabled}
            onClick={() => rate(option.value)}
            aria-keyshortcuts={hotkeys ? String(index + 1) : undefined}
            className={cn(
              "h-auto min-h-11 flex-col gap-0.5 py-2",
              option.className,
            )}
          >
            <span className="flex items-center gap-1.5 font-medium">
              {hotkeys ? (
                <kbd className="hidden rounded border border-current/30 px-1 font-mono text-[0.65rem] leading-4 opacity-70 sm:inline">
                  {index + 1}
                </kbd>
              ) : null}
              {option.label}
            </span>
            {hint ? <span className="text-xs font-normal opacity-75">{hint}</span> : null}
          </Button>
        );
      })}
    </div>
  );
}
