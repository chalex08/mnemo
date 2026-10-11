"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { AlarmClockIcon, PartyPopperIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";

import type { PatternOption, TodayQueue } from "../types";
import { FlashcardReview } from "./flashcard-review";
import { ItemList } from "./item-list";
import { ProgressBar } from "./progress-bar";
import { RecognitionReview } from "./recognition-review";
import { useStudySession } from "./use-study-session";

type QuickSection = "flashcards" | "recognition";

export type ReviewQueueContextValue = {
  queue: TodayQueue;
  /** Quick items rated in this visit, per type. */
  rated: Record<QuickSection, number>;
  /** completed / total for the session progress bar. */
  progress: { completed: number; total: number };
  /** Quick sections whose items were all rated or skipped. */
  finished: Record<QuickSection, boolean>;
};

type InternalContext = ReviewQueueContextValue & {
  markRated: (section: QuickSection) => void;
  markFinished: (section: QuickSection) => void;
  startStudy: () => void;
};

const ReviewQueueContext = createContext<InternalContext | null>(null);

function useInternalQueue(): InternalContext {
  const ctx = useContext(ReviewQueueContext);
  if (!ctx) throw new Error("Review queue components must be rendered inside <ReviewQueueProvider>");
  return ctx;
}

/** Read-only view of today's queue and live progress (e.g. for the session builder). */
export function useReviewQueue(): ReviewQueueContextValue {
  const { queue, rated, progress, finished } = useInternalQueue();
  return { queue, rated, progress, finished };
}

/**
 * Holds today's queue and the live progress shared by <TodaySummary /> and <ReviewQueue />.
 * Also owns the "review" study session: started on the first reveal/answer, ended when the quick
 * queue (flashcards + recognition) is finished, and best-effort on unmount / pagehide.
 * Key it by language + day so a new queue resets local state.
 */
export function ReviewQueueProvider({ queue, children }: { queue: TodayQueue; children: React.ReactNode }) {
  const [rated, setRated] = useState<Record<QuickSection, number>>({ flashcards: 0, recognition: 0 });
  const [finished, setFinished] = useState<Record<QuickSection, boolean>>({
    flashcards: queue.flashcards.length === 0,
    recognition: queue.recognition.length === 0,
  });
  const { ensureStarted, end } = useStudySession("review");

  const markRated = useCallback((section: QuickSection) => {
    setRated((r) => ({ ...r, [section]: r[section] + 1 }));
  }, []);

  const markFinished = useCallback((section: QuickSection) => {
    setFinished((f) => (f[section] ? f : { ...f, [section]: true }));
  }, []);

  // The quick queue is finished: end the study session (no-op if it never started).
  const quickDone = finished.flashcards && finished.recognition;
  useEffect(() => {
    if (quickDone) end();
  }, [quickDone, end]);

  const value = useMemo<InternalContext>(
    () => ({
      queue,
      rated,
      finished,
      progress: {
        completed: Math.min(queue.counts.done + rated.flashcards + rated.recognition, queue.counts.total),
        total: queue.counts.total,
      },
      markRated,
      markFinished,
      startStudy: ensureStarted,
    }),
    [queue, rated, finished, markRated, markFinished, ensureStarted],
  );

  return (
    <ReviewQueueContext.Provider value={value}>
      <div className="space-y-6">{children}</div>
    </ReviewQueueContext.Provider>
  );
}

const TYPE_LABELS = [
  ["flashcards", "Flashcards"],
  ["recognition", "Recognition"],
  ["templates", "Templates"],
  ["problems", "Problems"],
] as const;

/** Progress bar plus remaining counts per type and the overdue count. */
export function TodaySummary() {
  const { queue, rated, progress } = useInternalQueue();
  const remaining = {
    flashcards: Math.max(0, queue.counts.flashcards.pending - rated.flashcards),
    recognition: Math.max(0, queue.counts.recognition.pending - rated.recognition),
    templates: queue.counts.templates.pending,
    problems: queue.counts.problems.pending,
  };
  const pct = progress.total === 0 ? 0 : Math.round((progress.completed / progress.total) * 100);

  return (
    <Card size="sm">
      <CardContent className="space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-sm font-medium">Today&apos;s progress</span>
          <span className="text-sm text-muted-foreground tabular-nums">
            {progress.completed} / {progress.total} · {pct}%
          </span>
        </div>
        <ProgressBar value={progress.completed} max={progress.total} label="Today's reviews" />
        <ul className="flex flex-wrap gap-1.5" aria-label="Remaining by type">
          {TYPE_LABELS.filter(([key]) => queue[key].length > 0).map(([key, label]) => (
            <li key={key}>
              <Badge variant="secondary" className="tabular-nums">
                {label} {remaining[key]}
              </Badge>
            </li>
          ))}
          {queue.overdue > 0 ? (
            <li>
              <Badge variant="outline" className="border-warning/40 text-warning-foreground tabular-nums dark:text-warning">
                <AlarmClockIcon aria-hidden />
                {queue.overdue} overdue
              </Badge>
            </li>
          ) : null}
        </ul>
        {queue.counts.newFlashcardsDeferred > 0 ? (
          <p className="text-xs text-muted-foreground">
            {queue.counts.newFlashcardsDeferred} more new flashcard
            {queue.counts.newFlashcardsDeferred === 1 ? "" : "s"} held back by your daily limit.
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

/** The queue itself: inline flashcards and recognition, then template and problem links. */
export function ReviewQueue({ patterns }: { patterns: PatternOption[] }) {
  const { queue, finished, progress, markRated, markFinished, startStudy } = useInternalQueue();
  // Only one quick section listens for hotkeys: the one used last, else the first unfinished one.
  const [focused, setFocused] = useState<QuickSection | null>(null);
  const firstOpen: QuickSection | null = !finished.flashcards ? "flashcards" : !finished.recognition ? "recognition" : null;
  const active = focused && !finished[focused] ? focused : firstOpen;
  const allDone = progress.total > 0 && progress.completed >= progress.total;

  return (
    <div className="space-y-4">
      {allDone ? (
        <Card size="sm">
          <CardContent className="flex items-center gap-2 text-sm">
            <PartyPopperIcon className="size-4 text-success" aria-hidden />
            Everything due today is done. Nice work.
          </CardContent>
        </Card>
      ) : null}

      {queue.flashcards.length > 0 ? (
        <section
          id="review-flashcards"
          aria-label="Flashcards"
          className="scroll-mt-20"
          onPointerDownCapture={() => setFocused("flashcards")}
          onFocusCapture={() => setFocused("flashcards")}
        >
          <FlashcardReview
            items={queue.flashcards}
            hotkeys={active === "flashcards"}
            onFirstInteraction={startStudy}
            onItemDone={() => markRated("flashcards")}
            onFinished={() => markFinished("flashcards")}
          />
        </section>
      ) : null}

      {queue.recognition.length > 0 ? (
        <section
          id="review-recognition"
          aria-label="Recognition"
          className="scroll-mt-20"
          onPointerDownCapture={() => setFocused("recognition")}
          onFocusCapture={() => setFocused("recognition")}
        >
          <RecognitionReview
            items={queue.recognition}
            patterns={patterns}
            mode="due"
            hotkeys={active === "recognition"}
            onFirstInteraction={startStudy}
            onItemDone={() => markRated("recognition")}
            onFinished={() => markFinished("recognition")}
          />
        </section>
      ) : null}

      <ItemList kind="template" items={queue.templates} />
      <ItemList kind="problem" items={queue.problems} />
    </div>
  );
}
