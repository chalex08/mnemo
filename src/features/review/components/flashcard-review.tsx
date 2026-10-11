"use client";

import { useEffect, useEffectEvent, useRef, useState, useTransition } from "react";
import { CheckCircle2Icon, LayersIcon, SkipForwardIcon } from "lucide-react";
import { toast } from "sonner";

import { LanguageBadge, RatingButtons } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import type { ReviewRating } from "@/types";

import { reviewFlashcardAction } from "../actions";
import { previewIntervals } from "../intervals";
import type { QueueFlashcard } from "../types";
import { blurActiveElement, shouldIgnoreHotkey } from "./keyboard";

const DECK_LABEL: Record<QueueFlashcard["deck"], string> = {
  trigger: "Trigger",
  syntax: "Syntax",
  complexity: "Complexity",
};

export type FlashcardReviewProps = {
  items: QueueFlashcard[];
  /** Keyboard shortcuts (Space reveals, 1–4 rate). Enable for one section at a time. */
  hotkeys?: boolean;
  /** Called on the first reveal (e.g. to start a study session). */
  onFirstInteraction?: () => void;
  /** Called after a card was rated and saved. */
  onItemDone?: (item: QueueFlashcard, rating: ReviewRating) => void;
  /** Called once every card was rated or skipped. */
  onFinished?: () => void;
};

/** Inline flashcard review: front, "Show answer", back + FSRS rating buttons. One card at a time. */
export function FlashcardReview({
  items,
  hotkeys = true,
  onFirstInteraction,
  onItemDone,
  onFinished,
}: FlashcardReviewProps) {
  const [handled, setHandled] = useState<Record<string, "rated" | "skipped">>({});
  const [revealed, setRevealed] = useState<{ id: string; intervals: Record<ReviewRating, string> } | null>(null);
  const [isSaving, startSaving] = useTransition();
  const shownAtRef = useRef(0);
  const interactedRef = useRef(false);

  const remaining = items.filter((i) => !handled[i.reviewItemId]);
  const current = remaining[0] ?? null;
  const handledCount = items.length - remaining.length;
  const ratedCount = items.filter((i) => handled[i.reviewItemId] === "rated").length;
  const skippedCount = handledCount - ratedCount;
  const isRevealed = current !== null && revealed?.id === current.reviewItemId;

  useEffect(() => {
    shownAtRef.current = Date.now();
  }, [current?.reviewItemId]);

  const markHandled = (item: QueueFlashcard, how: "rated" | "skipped") => {
    setHandled((h) => ({ ...h, [item.reviewItemId]: how }));
    setRevealed(null);
    blurActiveElement();
    if (remaining.length <= 1) onFinished?.();
  };

  const reveal = () => {
    if (!current || isRevealed) return;
    if (!interactedRef.current) {
      interactedRef.current = true;
      onFirstInteraction?.();
    }
    setRevealed({ id: current.reviewItemId, intervals: previewIntervals(current.card, new Date()) });
  };

  const rate = (rating: ReviewRating) => {
    if (!current || !isRevealed || isSaving) return;
    const item = current;
    const durationMs = Date.now() - shownAtRef.current;
    startSaving(async () => {
      try {
        await reviewFlashcardAction({ flashcardId: item.flashcardId, rating, durationMs });
        markHandled(item, "rated");
        onItemDone?.(item, rating);
      } catch {
        toast.error("Couldn't save that review. Try again.");
      }
    });
  };

  const skip = () => {
    if (!current || isSaving) return;
    markHandled(current, "skipped");
  };

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== " " || shouldIgnoreHotkey(event)) return;
    if (!current || isRevealed) return;
    event.preventDefault();
    reveal();
  });

  useEffect(() => {
    if (!hotkeys) return;
    const handler = (e: KeyboardEvent) => onKeyDown(e);
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [hotkeys]);

  if (items.length === 0) return null;

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2">
          <LayersIcon className="size-4 text-muted-foreground" aria-hidden />
          Flashcards
        </CardTitle>
        <span className="text-xs text-muted-foreground tabular-nums">
          {current ? `${handledCount + 1} of ${items.length}` : `${items.length} of ${items.length}`}
        </span>
      </CardHeader>
      <CardContent>
        {current ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant="secondary">{DECK_LABEL[current.deck]}</Badge>
              {current.deck === "syntax" && current.language ? <LanguageBadge language={current.language} /> : null}
              {current.isNew ? <Badge variant="outline">New</Badge> : null}
              {current.overdue ? (
                <Badge variant="outline" className="border-warning/40 text-warning-foreground dark:text-warning">
                  Overdue
                </Badge>
              ) : null}
            </div>
            <p className="text-base font-medium whitespace-pre-wrap break-words">{current.front}</p>

            {isRevealed ? (
              <>
                <Separator />
                <p className="text-sm whitespace-pre-wrap break-words text-muted-foreground">{current.back}</p>
                <RatingButtons
                  variant="fsrs"
                  onRate={rate}
                  intervals={revealed?.intervals}
                  disabled={isSaving}
                  hotkeys={hotkeys}
                />
              </>
            ) : (
              <Button type="button" className="w-full sm:w-auto" onClick={reveal}>
                Show answer
                <kbd className="ml-1 hidden rounded border border-current/30 px-1 font-mono text-[0.65rem] leading-4 opacity-70 sm:inline">
                  Space
                </kbd>
              </Button>
            )}

            <div className="flex justify-end">
              <Button type="button" variant="ghost" size="sm" onClick={skip} disabled={isSaving}>
                <SkipForwardIcon data-icon="inline-start" aria-hidden />
                Skip
              </Button>
            </div>
          </div>
        ) : (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <CheckCircle2Icon className="size-4 text-success" aria-hidden />
            Flashcards done — {ratedCount} reviewed
            {skippedCount > 0 ? `, ${skippedCount} skipped (still due)` : ""}.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
