"use client";

import { PauseIcon, PlayIcon, RotateCcwIcon, TimerIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { formatDuration } from "./format-duration";
import { useTimer, type TimerMode } from "./use-timer";

/** Countdown switches to the warning colour when this many seconds (or fewer) remain. */
const WARNING_THRESHOLD_SECONDS = 60;

export type TimerProps = {
  /** Default "countdown". */
  mode?: TimerMode;
  /** Countdown length in seconds. Required for countdown. */
  durationSeconds?: number;
  /** Start immediately on mount. Default false. */
  autoStart?: boolean;
  /** Countdown only: fired once when time runs out. */
  onExpire?: () => void;
  /** Fired each time the elapsed whole-second count changes. */
  onTick?: (elapsedSeconds: number) => void;
  /** Smaller inline variant (icon-only, smaller controls) for headers and toolbars. */
  compact?: boolean;
  /** Hide the start/pause/reset controls (e.g. a mock interview clock that must keep running). */
  hideControls?: boolean;
  className?: string;
};

/**
 * Visual timer with start/pause/reset controls, built on {@link useTimer}
 * (drift-free, survives tab backgrounding). For custom UIs use `useTimer` directly.
 *
 * Changing `mode` / `durationSeconds` after mount does not restart the clock;
 * give the component a new `key` to start over.
 */
export function Timer({
  mode = "countdown",
  durationSeconds,
  autoStart = false,
  onExpire,
  onTick,
  compact = false,
  hideControls = false,
  className,
}: TimerProps) {
  const timer = useTimer({ mode, durationSeconds, autoStart, onExpire, onTick });
  const isWarning =
    timer.remainingSeconds !== null &&
    !timer.isExpired &&
    timer.remainingSeconds <= WARNING_THRESHOLD_SECONDS;

  const label = timer.isExpired
    ? "Time is up"
    : mode === "countdown"
      ? "Time remaining"
      : "Time elapsed";
  const buttonSize = compact ? "icon-xs" : "icon-sm";

  return (
    <div
      className={cn(
        "inline-flex items-center rounded-lg border bg-card transition-colors",
        compact ? "h-7 gap-1 pr-0.5 pl-2" : "h-9 gap-2 pr-1 pl-3",
        isWarning && "border-warning/50 bg-warning/10",
        timer.isExpired && "border-destructive/50 bg-destructive/10",
        className,
      )}
    >
      <TimerIcon
        aria-hidden
        className={cn(
          "shrink-0 text-muted-foreground",
          compact ? "size-3.5" : "size-4",
          isWarning && "text-warning-foreground dark:text-warning",
          timer.isExpired && "text-destructive",
        )}
      />
      <span
        role="timer"
        aria-label={label}
        className={cn(
          "font-mono tabular-nums",
          compact ? "min-w-[4ch] text-sm" : "min-w-[5ch] text-base font-medium",
          isWarning && "text-warning-foreground dark:text-warning",
          timer.isExpired && "text-destructive",
        )}
      >
        {formatDuration(timer.displaySeconds)}
      </span>
      {hideControls ? null : (
        <div className="flex items-center">
          <Button
            type="button"
            variant="ghost"
            size={buttonSize}
            onClick={timer.toggle}
            disabled={timer.isExpired}
            aria-label={timer.isRunning ? "Pause timer" : "Start timer"}
          >
            {timer.isRunning ? <PauseIcon /> : <PlayIcon />}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size={buttonSize}
            onClick={timer.reset}
            aria-label="Reset timer"
          >
            <RotateCcwIcon />
          </Button>
        </div>
      )}
    </div>
  );
}
