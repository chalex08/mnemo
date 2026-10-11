"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";


export type TimerMode = "countdown" | "stopwatch";

export type UseTimerOptions = {
  /** "countdown" counts down from `durationSeconds`; "stopwatch" counts up. Default "stopwatch". */
  mode?: TimerMode;
  /** Countdown length in seconds (required for countdown; ignored for stopwatch). */
  durationSeconds?: number;
  /** Start running on mount. Default false. */
  autoStart?: boolean;
  /** Countdown only: called once when the timer reaches zero (it then stops). */
  onExpire?: () => void;
  /** Called whenever the whole number of elapsed seconds changes. */
  onTick?: (elapsedSeconds: number) => void;
};

export type TimerState = {
  mode: TimerMode;
  /** Whole seconds elapsed since start (pauses excluded). */
  elapsedSeconds: number;
  /** Countdown: whole seconds left (rounded up). Stopwatch: null. */
  remainingSeconds: number | null;
  /** Seconds to show on the clock: remaining for countdown, elapsed for stopwatch. */
  displaySeconds: number;
  isRunning: boolean;
  /** Countdown reached zero. */
  isExpired: boolean;
  start: () => void;
  pause: () => void;
  toggle: () => void;
  /** Stop and return to zero elapsed (full duration for countdown). */
  reset: () => void;
};

const TICK_MS = 250;

/**
 * Headless, drift-free timer. Time is derived from `Date.now()` deltas rather
 * than by counting intervals, so it stays correct when the tab is backgrounded
 * (browsers throttle timers) and re-syncs as soon as the tab is visible again.
 *
 * @example
 * const timer = useTimer({ mode: "countdown", durationSeconds: 25 * 60, onExpire: finish });
 * <span>{formatDuration(timer.displaySeconds)}</span> // formatDuration from "@/components/shared"
 * <button onClick={timer.toggle}>{timer.isRunning ? "Pause" : "Start"}</button>
 */
export function useTimer({
  mode = "stopwatch",
  durationSeconds = 0,
  autoStart = false,
  onExpire,
  onTick,
}: UseTimerOptions = {}): TimerState {
  const [isRunning, setIsRunning] = useState(autoStart);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [isExpired, setIsExpired] = useState(false);

  /** Elapsed ms accumulated before the current run. */
  const baseMsRef = useRef(0);
  /** Date.now() when the current run started, or null when paused. */
  const startedAtRef = useRef<number | null>(null);
  const lastTickRef = useRef(0);

  const durationMs = Math.max(0, durationSeconds) * 1000;
  const isCountdown = mode === "countdown";

  const sync = useEffectEvent(() => {
    if (startedAtRef.current === null) return;
    let elapsed = baseMsRef.current + (Date.now() - startedAtRef.current);
    const expired = isCountdown && elapsed >= durationMs;
    if (expired) elapsed = durationMs;

    setElapsedMs(elapsed);
    const wholeSeconds = Math.floor(elapsed / 1000);
    if (wholeSeconds !== lastTickRef.current) {
      lastTickRef.current = wholeSeconds;
      onTick?.(wholeSeconds);
    }
    if (expired) {
      baseMsRef.current = elapsed;
      startedAtRef.current = null;
      setIsRunning(false);
      setIsExpired(true);
      onExpire?.();
    }
  });

  useEffect(() => {
    if (!isRunning) return;
    // Covers autoStart (state starts as running before any timestamp exists).
    if (startedAtRef.current === null) startedAtRef.current = Date.now();
    const id = window.setInterval(() => sync(), TICK_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") sync();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [isRunning]);

  const start = useCallback(() => {
    if (startedAtRef.current !== null) return;
    if (isCountdown && baseMsRef.current >= durationMs) return; // expired: reset first
    startedAtRef.current = Date.now();
    setIsRunning(true);
  }, [isCountdown, durationMs]);

  const pause = useCallback(() => {
    if (startedAtRef.current === null) return;
    const elapsed = baseMsRef.current + (Date.now() - startedAtRef.current);
    baseMsRef.current = isCountdown ? Math.min(elapsed, durationMs) : elapsed;
    startedAtRef.current = null;
    setElapsedMs(baseMsRef.current);
    setIsRunning(false);
  }, [isCountdown, durationMs]);

  const reset = useCallback(() => {
    baseMsRef.current = 0;
    startedAtRef.current = null;
    lastTickRef.current = 0;
    setElapsedMs(0);
    setIsExpired(false);
    setIsRunning(false);
  }, []);

  const toggle = useCallback(() => {
    if (isRunning) pause();
    else start();
  }, [isRunning, pause, start]);

  const elapsedSeconds = Math.floor(elapsedMs / 1000);
  const remainingSeconds = isCountdown
    ? Math.max(0, Math.ceil((durationMs - elapsedMs) / 1000))
    : null;

  return {
    mode,
    elapsedSeconds,
    remainingSeconds,
    displaySeconds: remainingSeconds ?? elapsedSeconds,
    isRunning,
    isExpired,
    start,
    pause,
    toggle,
    reset,
  };
}
