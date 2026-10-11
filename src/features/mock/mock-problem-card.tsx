"use client";

import { useState, useTransition } from "react";
import { CheckCircle2Icon, ExternalLinkIcon, Loader2Icon, PencilIcon } from "lucide-react";
import { toast } from "sonner";

import { CodeEditor, DifficultyBadge, formatDuration, LanguageBadge, Timer } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { Language } from "@/lib/language";
import { cn } from "@/lib/utils";
import type { AttemptOutcome, MockResult } from "@/types";

import { saveMockProblemAction } from "./actions";
import { OUTCOME_LABELS, OUTCOMES } from "./core";
import type { MockProblem } from "./queries";

export type MockProblemCardProps = {
  mockId: string;
  index: number;
  problem: MockProblem;
  language: Language;
  result: MockResult | undefined;
  /** Code already saved for this problem (when resuming). */
  initialCode?: string;
  /** Duration to record when the stopwatch was never started. */
  fallbackSeconds: () => number;
  disabled?: boolean;
  onSaved: (result: MockResult) => void;
};

export function OutcomeBadge({ outcome }: { outcome: AttemptOutcome }) {
  const solved = outcome === "solved_clean" || outcome === "solved_hints";
  return (
    <Badge
      variant="outline"
      className={cn(solved ? "border-success/30 bg-success/10 text-success" : "border-destructive/30 bg-destructive/10 text-destructive")}
    >
      {OUTCOME_LABELS[outcome]}
    </Badge>
  );
}

/** One problem during an active mock: stopwatch, LeetCode link, and the "Done" form. */
export function MockProblemCard({
  mockId,
  index,
  problem,
  language,
  result,
  initialCode = "",
  fallbackSeconds,
  disabled,
  onSaved,
}: MockProblemCardProps) {
  const [elapsed, setElapsed] = useState(0);
  const [editing, setEditing] = useState(false);
  const [outcome, setOutcome] = useState<AttemptOutcome | null>(result?.outcome ?? null);
  const [code, setCode] = useState(initialCode);
  const [pending, startTransition] = useTransition();
  const done = Boolean(result?.attemptId);
  const titleId = `mock-problem-${problem.id}`;

  function save() {
    if (!outcome) {
      toast.error("Choose an outcome first.");
      return;
    }
    const durationSeconds = elapsed > 0 ? elapsed : fallbackSeconds();
    startTransition(async () => {
      const res = await saveMockProblemAction({ mockId, problemId: problem.id, outcome, code, durationSeconds });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      onSaved({ problemId: problem.id, attemptId: res.attemptId, outcome: res.outcome, durationSeconds: res.durationSeconds });
      setEditing(false);
      toast.success(`Problem ${index + 1} saved`);
    });
  }

  return (
    <Card aria-labelledby={titleId} data-testid="mock-problem">
      <CardHeader>
        <CardTitle id={titleId} className="flex flex-wrap items-center gap-2">
          <span className="text-muted-foreground">{index + 1}.</span>
          <span className="min-w-0 break-words">{problem.title}</span>
        </CardTitle>
        <CardDescription className="flex flex-wrap items-center gap-2 pt-1">
          <DifficultyBadge difficulty={problem.difficulty} />
          <LanguageBadge language={language} />
          {done && result?.outcome ? <OutcomeBadge outcome={result.outcome} /> : null}
          {done ? (
            <span className="text-xs tabular-nums">{formatDuration(result?.durationSeconds ?? 0)}</span>
          ) : null}
        </CardDescription>
        <CardAction>
          <Timer mode="stopwatch" compact onTick={setElapsed} />
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-4">
        {problem.summary ? <p className="text-sm text-muted-foreground text-pretty">{problem.summary}</p> : null}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" asChild>
            <a href={problem.url} target="_blank" rel="noopener noreferrer">
              <ExternalLinkIcon />
              Open on LeetCode
            </a>
          </Button>
          {!editing ? (
            <Button size="sm" variant={done ? "outline" : "default"} onClick={() => setEditing(true)} disabled={disabled}>
              {done ? <PencilIcon /> : <CheckCircle2Icon />}
              {done ? "Edit" : "Done"}
            </Button>
          ) : null}
        </div>

        {editing ? (
          <div className="space-y-3 rounded-lg border p-3">
            <div className="space-y-2">
              <p className="text-sm font-medium" id={`${titleId}-outcome`}>
                How did it go?
              </p>
              <div role="group" aria-labelledby={`${titleId}-outcome`} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {OUTCOMES.map((o) => (
                  <Button
                    key={o}
                    type="button"
                    size="sm"
                    variant={outcome === o ? "default" : "outline"}
                    aria-pressed={outcome === o}
                    onClick={() => setOutcome(o)}
                  >
                    {OUTCOME_LABELS[o]}
                  </Button>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <p className="text-sm font-medium">Your code (optional)</p>
              <CodeEditor
                language={language}
                value={code}
                onChange={setCode}
                height={220}
                ariaLabel={`Code for ${problem.title}`}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button onClick={save} disabled={pending || disabled}>
                {pending ? <Loader2Icon className="animate-spin" /> : null}
                Save problem
              </Button>
              <Button variant="ghost" onClick={() => setEditing(false)} disabled={pending}>
                Cancel
              </Button>
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
