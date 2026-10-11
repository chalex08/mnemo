"use client";

import { CheckCircle2Icon, CircleAlertIcon, TimerOffIcon, XCircleIcon } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { PatternBadge, Timer, useMediaQuery } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

import { submitSprintAnswerAction, type SubmitSprintAnswerResult } from "../actions";
import { COMPLEXITY_OPTIONS, type ComplexityOption, type SprintTimeLimit } from "../core";
import { PatternPicker, type PickerPattern } from "./pattern-picker";

export type SprintItemView = { id: string; summary: string };

export type SprintRunnerProps = {
  items: SprintItemView[];
  requested: number;
  patterns: PickerPattern[];
  timeLimitSeconds: SprintTimeLimit;
  /** Called with every answer once the last item is done (or the user ends early). */
  onDone: (answers: SubmitSprintAnswerResult[]) => void;
  /** Leave without any answers. */
  onQuit: () => void;
};

/** Runs a sprint: one item at a time with a per-item countdown; reveals each answer after submit. */
export function SprintRunner({ items, requested, patterns, timeLimitSeconds, onDone, onQuit }: SprintRunnerProps) {
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<SubmitSprintAnswerResult[]>([]);
  const finePointer = useMediaQuery("(pointer: fine)");
  const item = items[index];
  const isLast = index === items.length - 1;
  const answeredCurrent = answers.length > index;

  function next() {
    if (isLast) onDone(answers);
    else setIndex((i) => i + 1);
  }

  function endEarly() {
    if (answers.length === 0) onQuit();
    else onDone(answers);
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm text-muted-foreground" aria-live="polite">
          Item <span className="font-medium text-foreground tabular-nums">{index + 1}</span> of{" "}
          <span className="tabular-nums">{items.length}</span>
          {items.length < requested ? (
            <span className="ml-1">(capped from {requested} — only {items.length} available)</span>
          ) : null}
        </div>
        <Button variant="ghost" size="sm" onClick={endEarly} disabled={answeredCurrent && isLast}>
          {answers.length === 0 ? "Quit" : "End sprint"}
        </Button>
      </div>
      <div className="h-1 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div
          className="h-full rounded-full bg-primary transition-all"
          style={{ width: `${((index + (answeredCurrent ? 1 : 0)) / items.length) * 100}%` }}
        />
      </div>
      <SprintItem
        key={item.id + index}
        item={item}
        patterns={patterns}
        timeLimitSeconds={timeLimitSeconds}
        autoFocus={finePointer}
        isLast={isLast}
        onAnswered={(r) => setAnswers((prev) => [...prev, r])}
        onNext={next}
      />
    </div>
  );
}

type SprintItemProps = {
  item: SprintItemView;
  patterns: PickerPattern[];
  timeLimitSeconds: SprintTimeLimit;
  autoFocus: boolean;
  isLast: boolean;
  onAnswered: (result: SubmitSprintAnswerResult) => void;
  onNext: () => void;
};

function SprintItem({ item, patterns, timeLimitSeconds, autoFocus, isLast, onAnswered, onNext }: SprintItemProps) {
  const [patternId, setPatternId] = useState<string | null>(null);
  const [complexity, setComplexity] = useState<ComplexityOption | null>(null);
  const [result, setResult] = useState<SubmitSprintAnswerResult | null>(null);
  const [timedOut, setTimedOut] = useState(false);
  const [pending, startTransition] = useTransition();
  const startedAtRef = useRef(0);
  const submittedRef = useRef(false);

  useEffect(() => {
    startedAtRef.current = Date.now();
  }, []);

  function submit(expired: boolean) {
    if (submittedRef.current) return;
    submittedRef.current = true;
    if (expired) setTimedOut(true);
    const responseMs = expired ? timeLimitSeconds * 1000 : Date.now() - startedAtRef.current;
    startTransition(async () => {
      try {
        const r = await submitSprintAnswerAction({
          itemId: item.id,
          chosenPatternId: expired ? null : patternId,
          chosenComplexity: expired ? null : complexity,
          responseMs,
          timeLimitSeconds,
        });
        setResult(r);
        onAnswered(r);
      } catch {
        submittedRef.current = false;
        toast.error("Couldn't save your answer — try again.");
      }
    });
  }

  // Ctrl/⌘+Enter submits from anywhere on the item.
  useEffect(() => {
    if (result) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && patternId) {
        e.preventDefault();
        submit(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const revealed = result !== null;

  return (
    <Card data-testid="sprint-item">
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <CardTitle className="text-sm font-medium text-muted-foreground">Which pattern solves this?</CardTitle>
        {revealed ? null : (
          <Timer
            mode="countdown"
            durationSeconds={timeLimitSeconds}
            autoStart
            hideControls
            compact
            onExpire={() => submit(true)}
          />
        )}
      </CardHeader>
      <CardContent className="space-y-5">
        <p className="text-base leading-relaxed text-pretty" data-testid="sprint-summary">
          {item.summary}
        </p>

        {revealed ? (
          <Reveal result={result} timedOut={timedOut} patterns={patterns} />
        ) : (
          <>
            <section className="space-y-2">
              <h3 className="text-sm font-medium">Pattern</h3>
              <PatternPicker
                patterns={patterns}
                selected={patternId ? [patternId] : []}
                onToggle={(id) => setPatternId((cur) => (cur === id ? null : id))}
                disabled={pending}
                autoFocus={autoFocus}
                label="Pattern"
              />
            </section>
            <section className="space-y-2">
              <h3 className="text-sm font-medium" id={`cx-${item.id}`}>
                Target time complexity
              </h3>
              <ComplexityPicker labelledBy={`cx-${item.id}`} value={complexity} onChange={setComplexity} disabled={pending} />
            </section>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="ghost" onClick={() => submit(true)} disabled={pending}>
                Skip
              </Button>
              <Button onClick={() => submit(false)} disabled={pending || !patternId}>
                {pending ? "Checking…" : "Submit"}
              </Button>
            </div>
          </>
        )}

        {revealed ? (
          <div className="flex justify-end">
            <Button onClick={onNext} autoFocus>
              {isLast ? "See results" : "Next"}
            </Button>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

function ComplexityPicker({
  value,
  onChange,
  disabled,
  labelledBy,
}: {
  value: ComplexityOption | null;
  onChange: (v: ComplexityOption) => void;
  disabled?: boolean;
  labelledBy: string;
}) {
  return (
    <div role="radiogroup" aria-labelledby={labelledBy} className="grid grid-cols-4 gap-1.5 sm:grid-cols-7">
      {COMPLEXITY_OPTIONS.map((opt) => (
        <Button
          key={opt}
          type="button"
          role="radio"
          aria-checked={value === opt}
          variant={value === opt ? "default" : "outline"}
          size="sm"
          className="h-9 px-1 font-mono text-xs"
          disabled={disabled}
          onClick={() => onChange(opt)}
        >
          {opt}
        </Button>
      ))}
    </div>
  );
}

function Reveal({
  result,
  timedOut,
  patterns,
}: {
  result: SubmitSprintAnswerResult;
  timedOut: boolean;
  patterns: PickerPattern[];
}) {
  const chosenName = result.chosenPatternId ? patterns.find((p) => p.id === result.chosenPatternId)?.name : null;
  const Icon = timedOut ? TimerOffIcon : result.correct ? CheckCircle2Icon : result.patternCorrect ? CircleAlertIcon : XCircleIcon;
  const title = timedOut
    ? "Time's up"
    : result.correct
      ? "Correct!"
      : result.patternCorrect
        ? "Right pattern, wrong complexity"
        : "Not quite";

  return (
    <div
      className={cn(
        "space-y-4 rounded-lg border p-4",
        result.correct ? "border-success/40 bg-success/10" : "border-destructive/40 bg-destructive/5",
      )}
      data-testid="sprint-reveal"
      data-attempt-id={result.attemptId}
      role="status"
    >
      <div className="flex items-center gap-2 font-medium">
        <Icon className={cn("size-5", result.correct ? "text-success" : "text-destructive")} aria-hidden />
        {title}
      </div>
      <dl className="grid gap-3 text-sm sm:grid-cols-[auto_1fr] sm:gap-x-4">
        <dt className="text-muted-foreground">Pattern</dt>
        <dd className="flex flex-wrap items-center gap-2">
          <PatternBadge name={result.answer.patternName} slug={result.answer.patternSlug} />
          {!result.patternCorrect ? (
            <span className="text-destructive">
              {chosenName ? (
                <>
                  you picked <s>{chosenName}</s>
                </>
              ) : (
                "no answer"
              )}
            </span>
          ) : null}
        </dd>

        <dt className="text-muted-foreground">Complexity</dt>
        <dd className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono">{result.answer.complexity ?? result.answer.complexityText ?? "—"}</span>
            {result.complexityCorrect === null ? (
              <span className="text-xs text-muted-foreground">(not graded)</span>
            ) : result.complexityCorrect ? (
              <CheckCircle2Icon className="size-4 text-success" aria-label="your complexity was right" />
            ) : (
              <span className="text-destructive">
                you picked {result.chosenComplexity ? <s className="font-mono">{result.chosenComplexity}</s> : "none"}
              </span>
            )}
          </div>
          {result.answer.complexityText && result.answer.complexityText !== result.answer.complexity ? (
            <div className="text-xs text-muted-foreground">{result.answer.complexityText}</div>
          ) : null}
        </dd>

        {result.answer.dataStructure ? (
          <>
            <dt className="text-muted-foreground">Data structure</dt>
            <dd>{result.answer.dataStructure}</dd>
          </>
        ) : null}
      </dl>
    </div>
  );
}
