"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { ArrowRightIcon, CheckIcon, PauseIcon, PlayIcon, RotateCcwIcon, XIcon } from "lucide-react";
import { toast } from "sonner";

import {
  CodeDiff,
  CodeEditor,
  formatDuration,
  LanguageBadge,
  RatingButtons,
  useTimer,
} from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { MASTERY_LABELS } from "@/features/patterns/mastery";
import { LANGUAGES, isPythonLanguage, type Language } from "@/lib/language";
import { endStudySession, startStudySession } from "@/lib/sessions";
import { cn } from "@/lib/utils";
import type { DrillRating } from "@/types";
import { submitDrillAction } from "../actions";
import { similarityPercent, stripComments } from "../normalize";
import type { DrillPattern } from "../queries";
import type { SaveDrillResult } from "../service";

export type DrillSpec = {
  pattern: DrillPattern;
  /** Language the user writes (and is scheduled for). */
  language: Language;
  /** Translate mode: the template shown as the prompt, in the other language. */
  sourceLanguage?: Language;
};

type Phase = "writing" | "review" | "saved";

const dueFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium" });

function scoreTone(score: number) {
  if (score >= 95) return "text-success";
  if (score >= 75) return "text-warning-foreground dark:text-warning";
  return "text-destructive";
}

/**
 * One drill: blank editor + stopwatch → diff vs the template (the user's own if they have one, else
 * the reference) with a similarity hint
 * → self-rating → saved. Logs a "drill" study session from start until it's rated (or left).
 */
export function DrillSession({
  spec,
  queuePosition,
  onNext,
  nextLabel,
  onExit,
  fromToday,
}: {
  spec: DrillSpec;
  /** e.g. "2 of 5" when drilling the due queue. */
  queuePosition?: string;
  /** Advance to the next drill (queue) — omitted when there is none. */
  onNext?: () => void;
  nextLabel?: string;
  onExit: () => void;
  fromToday?: boolean;
}) {
  const { pattern, language, sourceLanguage } = spec;
  const reference = pattern.templates[language];
  const ownTemplate = pattern.custom[language];
  const referenceLabel = ownTemplate ? "Your template" : "Reference";
  const [code, setCode] = useState("");
  const [phase, setPhase] = useState<Phase>("writing");
  const [hideComments, setHideComments] = useState(false);
  const [result, setResult] = useState<SaveDrillResult | null>(null);
  const [isSaving, startSaving] = useTransition();
  const timer = useTimer({ mode: "stopwatch", autoStart: true });
  const sessionRef = useRef<Promise<{ id: string } | null> | null>(null);

  // Study session for this drill. Ended explicitly after rating; unmount cleanup is best effort.
  useEffect(() => {
    const session = startStudySession("drill").catch(() => null);
    sessionRef.current = session;
    return () => {
      void session.then((s) => (s ? endStudySession(s.id).catch(() => undefined) : undefined));
    };
  }, []);

  const score = useMemo(
    () => (phase === "writing" ? null : similarityPercent(reference, code, language)),
    [phase, reference, code, language],
  );
  const shownReference = hideComments ? stripComments(reference, language) : reference;
  const shownSource = sourceLanguage
    ? hideComments
      ? stripComments(pattern.templates[sourceLanguage], sourceLanguage)
      : pattern.templates[sourceLanguage]
    : "";

  const check = () => {
    timer.pause();
    setPhase("review");
  };

  const rate = (rating: DrillRating) =>
    startSaving(async () => {
      try {
        const saved = await submitDrillAction({
          patternId: pattern.id,
          language,
          code,
          rating,
          durationSeconds: timer.elapsedSeconds,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        });
        setResult(saved);
        setPhase("saved");
        const session = await sessionRef.current;
        if (session) void endStudySession(session.id).catch(() => undefined);
        if (saved.posted.templateMastered) {
          toast.success(`${pattern.name} (${LANGUAGES[language].displayName}) mastered! 🎉`);
        } else {
          toast.success("Drill saved");
        }
      } catch {
        toast.error("Couldn't save the drill — try again");
      }
    });

  const editorHeight = Math.min(Math.max(reference.split("\n").length * 21 + 60, 260), 560);

  return (
    <div className="space-y-4" data-testid="drill-session">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-lg font-semibold">
          <Link href={`/patterns/${pattern.slug}`} className="hover:underline">
            {pattern.name}
          </Link>
        </h2>
        {queuePosition ? <Badge variant="secondary">{queuePosition}</Badge> : null}
        {sourceLanguage ? (
          <Badge variant="outline">
            Translate {LANGUAGES[sourceLanguage].displayName} → {LANGUAGES[language].displayName}
          </Badge>
        ) : null}
        <LanguageBadge language={language} />
        <div
          className="flex items-center gap-1 rounded-md border px-2 py-1 font-mono text-sm tabular-nums"
          aria-label="Stopwatch"
          data-testid="stopwatch"
        >
          {formatDuration(timer.elapsedSeconds)}
          {phase === "writing" ? (
            <Button
              size="icon-xs"
              variant="ghost"
              onClick={timer.toggle}
              aria-label={timer.isRunning ? "Pause stopwatch" : "Resume stopwatch"}
            >
              {timer.isRunning ? <PauseIcon /> : <PlayIcon />}
            </Button>
          ) : null}
        </div>
      </div>

      {phase === "writing" ? (
        <>
          <div className={cn("grid gap-4", sourceLanguage && "lg:grid-cols-2")}>
            {sourceLanguage ? (
              <div className="min-w-0 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">
                    {pattern.custom[sourceLanguage] ? "Your " : ""}
                    {LANGUAGES[sourceLanguage].displayName} template
                  </span>
                  <div className="flex items-center gap-2">
                    <Switch id="hide-source-comments" size="sm" checked={hideComments} onCheckedChange={setHideComments} />
                    <Label htmlFor="hide-source-comments" className="text-sm font-normal">
                      Hide comments
                    </Label>
                  </div>
                </div>
                <CodeEditor
                  language={sourceLanguage}
                  value={shownSource}
                  readOnly
                  height={editorHeight}
                  ariaLabel={`${LANGUAGES[sourceLanguage].displayName} template to translate`}
                />
              </div>
            ) : null}
            <div className="min-w-0 space-y-2">
              <span className="text-sm font-medium">
                {sourceLanguage
                  ? `Your ${LANGUAGES[language].displayName} version`
                  : `Write the ${LANGUAGES[language].displayName} template from memory`}
              </span>
              <CodeEditor
                language={language}
                value={code}
                onChange={setCode}
                height={editorHeight}
                ariaLabel={`Your ${LANGUAGES[language].displayName} code`}
              />
            </div>
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
            <Button variant="ghost" onClick={onExit}>
              <XIcon data-icon="inline-start" />
              Cancel
            </Button>
            <Button onClick={check} size="lg">
              <CheckIcon data-icon="inline-start" />
              {code.trim() ? "Submit & compare" : "Show the template"}
            </Button>
          </div>
        </>
      ) : (
        <Card>
          <CardHeader className="gap-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <CardTitle className="text-base">
                {ownTemplate ? "Compare with your template" : "Compare with the reference"}
              </CardTitle>
              <div className="flex items-center gap-2">
                <Switch id="hide-ref-comments" size="sm" checked={hideComments} onCheckedChange={setHideComments} />
                <Label htmlFor="hide-ref-comments" className="text-sm font-normal">
                  Hide comments in {ownTemplate ? "your template" : "reference"}
                </Label>
              </div>
            </div>
            {score !== null ? (
              <p className="text-sm" data-testid="similarity">
                <span className={cn("text-2xl font-semibold tabular-nums", scoreTone(score))}>{score}%</span>{" "}
                <span className="text-muted-foreground">
                  token match, ignoring whitespace and comments
                  {isPythonLanguage(language) ? " (indentation structure still counts)" : ""} — a hint, not a grade.
                </span>
              </p>
            ) : null}
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 text-xs text-muted-foreground">
              <span>{referenceLabel}</span>
              <span className="text-right md:text-left">This attempt</span>
            </div>
            <CodeDiff original={shownReference} modified={code} language={language} height={editorHeight} />

            {phase === "review" ? (
              <div className="space-y-2">
                <p className="text-sm font-medium">How did you do?</p>
                <RatingButtons variant="drill" onRate={rate} disabled={isSaving} hotkeys />
              </div>
            ) : result ? (
              <div className="space-y-4" data-testid="drill-saved">
                <p className="text-sm">
                  Saved. {LANGUAGES[language].displayName} template:{" "}
                  <span className="font-medium">{MASTERY_LABELS[result.mastery]}</span> · next review{" "}
                  <span className="font-medium">{dueFormat.format(new Date(result.due))}</span>
                </p>
                <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                  {onNext ? (
                    <Button onClick={onNext}>
                      {nextLabel ?? "Next"}
                      <ArrowRightIcon data-icon="inline-end" />
                    </Button>
                  ) : null}
                  {fromToday ? (
                    <Button asChild variant={onNext ? "outline" : "default"}>
                      <Link href="/today">Back to Today</Link>
                    </Button>
                  ) : null}
                  <Button variant="outline" onClick={onExit}>
                    <RotateCcwIcon data-icon="inline-start" />
                    New drill
                  </Button>
                  <Button asChild variant="ghost">
                    <Link href={`/patterns/${pattern.slug}#drill-history`}>View pattern</Link>
                  </Button>
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
