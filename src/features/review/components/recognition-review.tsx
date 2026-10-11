"use client";

import { useEffect, useEffectEvent, useRef, useState, useTransition } from "react";
import { CheckCircle2Icon, ScanSearchIcon, SkipForwardIcon, XCircleIcon } from "lucide-react";
import { toast } from "sonner";

import { PatternBadge } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { ReviewRating } from "@/types";

import { reviewRecognitionAction } from "../actions";
import type { PatternOption, QueueRecognition, RecognitionMode, RecognitionResult } from "../types";
import { blurActiveElement, isDesktopViewport, shouldIgnoreHotkey } from "./keyboard";
import { PatternPicker } from "./pattern-picker";

const RATING_LABEL: Record<ReviewRating, string> = {
  again: "Again",
  hard: "Hard",
  good: "Good",
  easy: "Easy",
};

export type RecognitionReviewProps = {
  items: QueueRecognition[];
  /** Full pattern list for the picker (see getPatternOptions). */
  patterns: PatternOption[];
  /** "due": SRS review (recordReview). "sprint": recognition_attempts only, no SRS. */
  mode: RecognitionMode;
  /** Card title (default "Recognition" / "Recognition sprint"). */
  title?: string;
  /** Space/Enter = next. Enable for one section at a time. Default true. */
  hotkeys?: boolean;
  /** Called on the first answer (e.g. to start a study session). */
  onFirstInteraction?: () => void;
  /** Called when an answer was checked and saved. */
  onItemDone?: (item: QueueRecognition, result: RecognitionResult) => void;
  /** Called after the last item (answered or skipped) — with the number answered correctly. */
  onFinished?: (summary: { answered: number; correct: number; skipped: number }) => void;
  className?: string;
};

type Handled = { kind: "answered"; correct: boolean } | { kind: "skipped" };

/**
 * Inline recognition review: read the summary, pick the pattern, see the answer and the
 * auto-rating (correct ≤ 20s = Good, slower = Hard, wrong = Again). Reusable for sprints.
 */
export function RecognitionReview({
  items,
  patterns,
  mode,
  title,
  hotkeys = true,
  onFirstInteraction,
  onItemDone,
  onFinished,
  className,
}: RecognitionReviewProps) {
  const [handled, setHandled] = useState<Record<string, Handled>>({});
  const [result, setResult] = useState<{ itemId: string; chosen: string | null; result: RecognitionResult } | null>(
    null,
  );
  const [isChecking, startChecking] = useTransition();
  const shownAtRef = useRef(0);
  const interactedRef = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);

  const remaining = items.filter((i) => !handled[i.itemId]);
  const current = remaining[0] ?? null;
  const handledCount = items.length - remaining.length;
  const answeredResult = current && result?.itemId === current.itemId ? result : null;
  const stats = summarize(items, handled);
  const patternName = (id: string | null) => (id ? (patterns.find((p) => p.id === id)?.name ?? "Unknown") : null);

  useEffect(() => {
    shownAtRef.current = Date.now();
  }, [current?.itemId]);

  useEffect(() => {
    if (answeredResult) nextRef.current?.focus({ preventScroll: true });
  }, [answeredResult]);

  const advance = (item: QueueRecognition, entry: Handled) => {
    const nextHandled = { ...handled, [item.itemId]: entry };
    setHandled(nextHandled);
    setResult(null);
    blurActiveElement();
    if (remaining.length <= 1) {
      onFinished?.(summarize(items, nextHandled));
    } else if (hotkeys && isDesktopViewport()) {
      requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
    }
  };

  const pick = (chosenPatternId: string | null) => {
    if (!current || answeredResult || isChecking) return;
    const item = current;
    const responseMs = Date.now() - shownAtRef.current;
    if (!interactedRef.current) {
      interactedRef.current = true;
      onFirstInteraction?.();
    }
    startChecking(async () => {
      try {
        const res = await reviewRecognitionAction({ itemId: item.itemId, chosenPatternId, responseMs, mode });
        setResult({ itemId: item.itemId, chosen: chosenPatternId, result: res });
        onItemDone?.(item, res);
      } catch {
        toast.error("Couldn't check that answer. Try again.");
      }
    });
  };

  const next = () => {
    if (!current || !answeredResult) return;
    advance(current, { kind: "answered", correct: answeredResult.result.correct });
  };

  const skip = () => {
    if (!current || answeredResult || isChecking) return;
    advance(current, { kind: "skipped" });
  };

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if ((event.key !== " " && event.key !== "Enter") || shouldIgnoreHotkey(event)) return;
    if (!answeredResult) return;
    event.preventDefault();
    next();
  });

  useEffect(() => {
    if (!hotkeys) return;
    const handler = (e: KeyboardEvent) => onKeyDown(e);
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [hotkeys]);

  if (items.length === 0) return null;

  return (
    <Card className={className}>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2">
          <ScanSearchIcon className="size-4 text-muted-foreground" aria-hidden />
          {title ?? (mode === "sprint" ? "Recognition sprint" : "Recognition")}
        </CardTitle>
        <span className="text-xs text-muted-foreground tabular-nums">
          {current ? `${handledCount + 1} of ${items.length}` : `${items.length} of ${items.length}`}
        </span>
      </CardHeader>
      <CardContent>
        {current ? (
          <div className="space-y-4">
            <div className="space-y-1">
              <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Which pattern fits?
              </p>
              <p className="text-base whitespace-pre-wrap break-words">{current.summary}</p>
            </div>

            {answeredResult ? (
              <div className="space-y-3">
                <div
                  className={cn(
                    "flex items-start gap-2 rounded-lg border px-3 py-2 text-sm",
                    answeredResult.result.correct
                      ? "border-success/30 bg-success/10 text-success"
                      : "border-destructive/30 bg-destructive/10 text-destructive",
                  )}
                  role="status"
                >
                  {answeredResult.result.correct ? (
                    <CheckCircle2Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
                  ) : (
                    <XCircleIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
                  )}
                  <span>
                    {answeredResult.result.correct
                      ? "Correct!"
                      : answeredResult.chosen
                        ? `Not quite — you picked ${patternName(answeredResult.chosen)}.`
                        : "No answer — here it is."}
                  </span>
                </div>
                <dl className="grid gap-2 text-sm sm:grid-cols-3">
                  <div className="space-y-1">
                    <dt className="text-xs text-muted-foreground">Pattern</dt>
                    <dd>
                      <PatternBadge name={answeredResult.result.answer.name} slug={answeredResult.result.answer.slug} />
                    </dd>
                  </div>
                  <div className="space-y-1">
                    <dt className="text-xs text-muted-foreground">Data structure</dt>
                    <dd>{answeredResult.result.answer.dataStructure || "—"}</dd>
                  </div>
                  <div className="space-y-1">
                    <dt className="text-xs text-muted-foreground">Complexity</dt>
                    <dd className="font-mono text-xs">{answeredResult.result.answer.complexity || "—"}</dd>
                  </div>
                </dl>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {mode === "due" ? (
                    <span className="text-xs text-muted-foreground">
                      Auto-rated <Badge variant="secondary">{RATING_LABEL[answeredResult.result.rating]}</Badge>
                    </span>
                  ) : (
                    <span />
                  )}
                  <Button ref={nextRef} type="button" size="lg" onClick={next}>
                    Next
                    <kbd className="ml-1 hidden rounded border border-current/30 px-1 font-mono text-[0.65rem] leading-4 opacity-70 sm:inline">
                      Space
                    </kbd>
                  </Button>
                </div>
              </div>
            ) : (
              <PatternPicker
                key={current.itemId}
                patterns={patterns}
                onPick={pick}
                disabled={isChecking}
                inputRef={inputRef}
                actions={
                  <Button type="button" variant="ghost" size="sm" onClick={skip} disabled={isChecking}>
                    <SkipForwardIcon data-icon="inline-start" aria-hidden />
                    Skip
                  </Button>
                }
              />
            )}
          </div>
        ) : (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <CheckCircle2Icon className="size-4 text-success" aria-hidden />
            {mode === "sprint" ? "Sprint done" : "Recognition done"} — {stats.correct} of {stats.answered} correct
            {stats.skipped > 0 ? `, ${stats.skipped} skipped` : ""}.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function summarize(items: QueueRecognition[], handled: Record<string, Handled>) {
  let answered = 0;
  let correct = 0;
  let skipped = 0;
  for (const item of items) {
    const h = handled[item.itemId];
    if (!h) continue;
    if (h.kind === "skipped") skipped += 1;
    else {
      answered += 1;
      if (h.correct) correct += 1;
    }
  }
  return { answered, correct, skipped };
}
