"use client";

import Link from "next/link";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { CheckCircle2Icon } from "lucide-react";
import { toast } from "sonner";

import { formatDuration, RatingButtons } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { endStudySession, startStudySession } from "@/lib/sessions";
import type { ReviewRating } from "@/types";
import { recordFlashcardReviewAction } from "../actions";
import { intervalHints } from "../intervals";
import type { StudyCard } from "../types";
import { CardBack, CardFront, CardMeta } from "./card-content";
import { FlipCard } from "./flip-card";

/** A card rated "again" comes back at the end of the session at most this many times. */
const MAX_AGAIN_REPEATS = 2;

const RATING_LABELS: Record<ReviewRating, string> = { again: "Again", hard: "Hard", good: "Good", easy: "Easy" };

function isTypingOrControl(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return ["INPUT", "TEXTAREA", "SELECT", "BUTTON", "A"].includes(target.tagName) || !!target.closest("[role=dialog]");
}

export function StudySession({ initialCards, restartHref }: { initialCards: StudyCard[]; restartHref: string }) {
  const [queue, setQueue] = useState(initialCards);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [hints, setHints] = useState<Partial<Record<ReviewRating, string>>>();
  const [saving, setSaving] = useState(false);
  const [finished, setFinished] = useState(false);
  const [tally, setTally] = useState<Record<ReviewRating, number>>({ again: 0, hard: 0, good: 0, easy: 0 });
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const sessionId = useRef<string | null>(null);
  const startedAt = useRef<number>(0);
  const shownAt = useRef<number>(0);
  const repeats = useRef(new Map<string, number>());

  // Study-time tracking: one "review" session per mount, ended on finish or unmount.
  useEffect(() => {
    let cancelled = false;
    startedAt.current = Date.now();
    shownAt.current = Date.now();
    startStudySession("review")
      .then((s) => {
        if (cancelled) void endStudySession(s.id).catch(() => {});
        else sessionId.current = s.id;
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      const id = sessionId.current;
      sessionId.current = null;
      if (id) void endStudySession(id).catch(() => {});
    };
  }, []);

  const card = queue[index];

  function flip() {
    if (finished || !card) return;
    if (!flipped) setHints(intervalHints(card.review, new Date()));
    setFlipped((f) => !f);
  }

  function finish() {
    setFinished(true);
    setElapsedSeconds(Math.round((Date.now() - startedAt.current) / 1000));
    const id = sessionId.current;
    sessionId.current = null;
    if (id) void endStudySession(id).catch(() => {});
  }

  async function rate(rating: ReviewRating) {
    if (!card || !flipped || saving) return;
    setSaving(true);
    try {
      const res = await recordFlashcardReviewAction({
        cardId: card.id,
        rating,
        durationMs: Date.now() - shownAt.current,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setTally((t) => ({ ...t, [rating]: t[rating] + 1 }));
      let nextQueue = queue;
      const seen = repeats.current.get(card.id) ?? 0;
      if (rating === "again" && seen < MAX_AGAIN_REPEATS) {
        repeats.current.set(card.id, seen + 1);
        nextQueue = [...queue, { ...card, isNew: false, review: res.data.review }];
        setQueue(nextQueue);
      }
      if (index + 1 >= nextQueue.length) {
        finish();
      } else {
        setIndex(index + 1);
        setFlipped(false);
        setHints(undefined);
        shownAt.current = Date.now();
      }
    } catch {
      toast.error("Couldn't save your rating. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (finished || flipped || event.repeat) return;
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key !== " " && event.key !== "Enter") return;
    if (isTypingOrControl(event.target)) return;
    event.preventDefault();
    flip();
  });

  useEffect(() => {
    const handler = (e: KeyboardEvent) => onKeyDown(e);
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  if (finished || !card) {
    const reviewed = tally.again + tally.hard + tally.good + tally.easy;
    return (
      <div className="mx-auto flex max-w-xl flex-col items-center gap-4 rounded-xl border p-6 text-center" data-testid="study-summary">
        <CheckCircle2Icon className="size-10 text-success" aria-hidden />
        <div className="space-y-1">
          <h2 className="text-lg font-semibold">Session complete</h2>
          <p className="text-sm text-muted-foreground">
            {reviewed} {reviewed === 1 ? "review" : "reviews"} in {formatDuration(elapsedSeconds)}
          </p>
        </div>
        <dl className="grid w-full grid-cols-4 gap-2 text-sm">
          {(Object.keys(RATING_LABELS) as ReviewRating[]).map((r) => (
            <div key={r} className="rounded-lg bg-muted px-2 py-2">
              <dt className="text-muted-foreground">{RATING_LABELS[r]}</dt>
              <dd className="text-lg font-semibold tabular-nums">{tally[r]}</dd>
            </div>
          ))}
        </dl>
        <div className="flex flex-wrap justify-center gap-2">
          <Button asChild>
            <Link href="/flashcards">Back to decks</Link>
          </Button>
          <Button asChild variant="outline">
            <a href={restartHref}>Study more</a>
          </Button>
        </div>
      </div>
    );
  }

  const progress = Math.round((index / queue.length) * 100);

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span data-testid="study-progress">
            Card {index + 1} of {queue.length}
          </span>
          <Button variant="ghost" size="sm" onClick={finish}>
            End session
          </Button>
        </div>
        <div
          className="h-1.5 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={queue.length}
          aria-valuenow={index}
          aria-label="Session progress"
        >
          <div className="h-full bg-primary transition-[width] motion-reduce:transition-none" style={{ width: `${progress}%` }} />
        </div>
      </div>

      <FlipCard
        key={`${card.id}-${index}`}
        flipped={flipped}
        onFlip={flip}
        front={
          <div className="flex h-full flex-col gap-4">
            <CardMeta card={card} isNew={card.isNew} />
            <CardFront card={card} className="my-auto text-lg" />
            <p className="text-xs text-muted-foreground">Click or press Space to reveal</p>
          </div>
        }
        back={
          <div className="flex h-full flex-col gap-3">
            <CardMeta card={card} isNew={card.isNew} />
            <CardFront card={card} className="text-sm text-muted-foreground" />
            <CardBack card={card} />
          </div>
        }
      />

      {flipped ? (
        <RatingButtons variant="fsrs" onRate={rate} intervals={hints} disabled={saving} hotkeys />
      ) : (
        <Button size="lg" className="h-11" onClick={flip}>
          Show answer
        </Button>
      )}

      <p className="hidden text-center text-xs text-muted-foreground sm:block">
        <kbd className="rounded border px-1 font-mono">Space</kbd> / <kbd className="rounded border px-1 font-mono">Enter</kbd> flip
        {" · "}
        <kbd className="rounded border px-1 font-mono">1</kbd>–<kbd className="rounded border px-1 font-mono">4</kbd> rate Again /
        Hard / Good / Easy
      </p>
    </div>
  );
}
