"use client";

import { useEffect, useState, useTransition } from "react";
import { CheckIcon, ChevronDownIcon, ExternalLinkIcon, HelpCircleIcon, Loader2Icon, XIcon } from "lucide-react";
import { toast } from "sonner";

import { CodeEditor, DifficultyBadge, formatDuration, LanguageBadge, PatternBadge } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { Language } from "@/lib/language";
import type { AttemptOutcome, Difficulty } from "@/types";

import { saveDebriefAction } from "./actions";
import { guessMatches, NOT_SURE } from "./core";
import { OutcomeBadge } from "./mock-problem-card";
import type { PatternRef } from "./queries";
import { endMockStudySession } from "./study-session";

export type DebriefProblem = {
  id: string;
  title: string;
  url: string;
  difficulty: Difficulty;
  patterns: PatternRef[];
  attempt: {
    id: string;
    outcome: AttemptOutcome;
    durationSeconds: number;
    code: string;
    keyInsight: string | null;
    /** Saved guess (pattern name or "Not sure"), null if none yet. */
    guess: string | null;
  } | null;
};

const NOT_SURE_VALUE = "__not_sure__";

/** Ends this tab's study session for the mock if it is still open (e.g. finished by timeout). */
export function EndMockStudySession({ mockId }: { mockId: string }) {
  useEffect(() => {
    void endMockStudySession(mockId);
  }, [mockId]);
  return null;
}

function GuessResult({ guess, patternNames }: { guess: string | null; patternNames: string[] }) {
  if (!guess) return null;
  const matched = guessMatches(guess, patternNames);
  if (matched === null) {
    return (
      <p className="flex items-center gap-1.5 text-sm text-muted-foreground" data-testid="guess-result">
        <HelpCircleIcon className="size-4" aria-hidden /> You weren&apos;t sure.
      </p>
    );
  }
  return matched ? (
    <p className="flex items-center gap-1.5 text-sm text-success" data-testid="guess-result">
      <CheckIcon className="size-4" aria-hidden /> Your guess ({guess}) matched.
    </p>
  ) : (
    <p className="flex items-center gap-1.5 text-sm text-destructive" data-testid="guess-result">
      <XIcon className="size-4" aria-hidden /> You guessed {guess} — not a match.
    </p>
  );
}

function DebriefCard({
  mockId,
  index,
  language,
  problem,
  patternOptions,
}: {
  mockId: string;
  index: number;
  language: Language;
  problem: DebriefProblem;
  patternOptions: PatternRef[];
}) {
  const attempt = problem.attempt;
  const initialGuess = attempt?.guess ?? null;
  const initialValue =
    initialGuess === null
      ? ""
      : initialGuess === NOT_SURE
        ? NOT_SURE_VALUE
        : (patternOptions.find((p) => p.name === initialGuess)?.id ?? "");
  const [guessValue, setGuessValue] = useState(initialValue);
  const [insight, setInsight] = useState(attempt?.keyInsight ?? "");
  const [savedGuess, setSavedGuess] = useState<string | null>(initialGuess);
  const [showCode, setShowCode] = useState(false);
  const [pending, startTransition] = useTransition();
  const titleId = `debrief-${problem.id}`;
  const patternNames = problem.patterns.map((p) => p.name);

  function save() {
    if (!attempt) return;
    if (!guessValue) {
      toast.error("Pick the pattern you thought it was (or Not sure).");
      return;
    }
    startTransition(async () => {
      const res = await saveDebriefAction({
        mockId,
        attemptId: attempt.id,
        guessPatternId: guessValue === NOT_SURE_VALUE ? null : guessValue,
        keyInsight: insight,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setSavedGuess(res.guess ?? NOT_SURE);
      toast.success("Debrief saved");
    });
  }

  return (
    <Card aria-labelledby={titleId} data-testid="debrief-problem">
      <CardHeader>
        <CardTitle id={titleId} className="flex flex-wrap items-center gap-2">
          <span className="text-muted-foreground">{index + 1}.</span>
          <a href={problem.url} target="_blank" rel="noopener noreferrer" className="min-w-0 break-words hover:underline">
            {problem.title}
          </a>
          <ExternalLinkIcon className="size-3.5 text-muted-foreground" aria-hidden />
        </CardTitle>
        <CardDescription className="flex flex-wrap items-center gap-2 pt-1">
          <DifficultyBadge difficulty={problem.difficulty} />
          <LanguageBadge language={language} />
          {attempt ? <OutcomeBadge outcome={attempt.outcome} /> : null}
          {attempt ? <span className="text-xs tabular-nums">Time {formatDuration(attempt.durationSeconds)}</span> : null}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-muted-foreground uppercase">Pattern</p>
          <div className="flex flex-wrap gap-1.5" data-testid="revealed-patterns">
            {problem.patterns.length ? (
              problem.patterns.map((p) => <PatternBadge key={p.id} name={p.name} slug={p.slug} />)
            ) : (
              <span className="text-sm text-muted-foreground">No pattern tagged</span>
            )}
          </div>
        </div>

        {attempt ? (
          <>
            <div>
              <Button
                variant="ghost"
                size="sm"
                aria-expanded={showCode}
                onClick={() => setShowCode((v) => !v)}
                className="-ml-2"
              >
                <ChevronDownIcon className={showCode ? "rotate-180 transition-transform" : "transition-transform"} />
                {showCode ? "Hide code" : "Show code"}
              </Button>
              {showCode ? (
                attempt.code ? (
                  <CodeEditor language={language} value={attempt.code} readOnly height={240} ariaLabel={`Your code for ${problem.title}`} />
                ) : (
                  <p className="text-sm text-muted-foreground">No code saved.</p>
                )
              ) : null}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor={`${titleId}-guess`}>Which pattern did you think it was?</Label>
                <Select value={guessValue} onValueChange={setGuessValue}>
                  <SelectTrigger id={`${titleId}-guess`} className="w-full">
                    <SelectValue placeholder="Choose a pattern" />
                  </SelectTrigger>
                  <SelectContent>
                    {patternOptions.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                    <SelectItem value={NOT_SURE_VALUE}>{NOT_SURE}</SelectItem>
                  </SelectContent>
                </Select>
                <GuessResult guess={savedGuess} patternNames={patternNames} />
              </div>
              <div className="space-y-2">
                <Label htmlFor={`${titleId}-insight`}>Key insight</Label>
                <Textarea
                  id={`${titleId}-insight`}
                  value={insight}
                  onChange={(e) => setInsight(e.target.value)}
                  maxLength={4000}
                  rows={3}
                  placeholder="What would make you spot it faster next time?"
                />
              </div>
            </div>
            <Button onClick={save} disabled={pending}>
              {pending ? <Loader2Icon className="animate-spin" /> : null}
              Save debrief
            </Button>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}

export function MockDebrief({
  mockId,
  language,
  problems,
  patternOptions,
}: {
  mockId: string;
  language: Language;
  problems: DebriefProblem[];
  patternOptions: PatternRef[];
}) {
  return (
    <div className="space-y-4">
      <EndMockStudySession mockId={mockId} />
      {problems.map((p, i) => (
        <DebriefCard key={p.id} mockId={mockId} index={i} language={language} problem={p} patternOptions={patternOptions} />
      ))}
    </div>
  );
}
