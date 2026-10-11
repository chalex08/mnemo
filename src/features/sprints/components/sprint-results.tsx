"use client";

import Link from "next/link";
import { CheckIcon, MinusIcon, RotateCcwIcon, XIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

import type { FinishSprintResult, SubmitSprintAnswerResult } from "../actions";
import { formatResponseMs } from "../core";
import { ConfusionMap } from "./confusion-map";
import { PatternAccuracyList, StatTile } from "./stats-panels";
import type { SprintItemView } from "./sprint-runner";

/** End-of-sprint view: score, timing, per-pattern breakdown, item review and the history-wide confusion map. */
export function SprintResults({
  result,
  answers,
  items,
  studySessionId,
  onAgain,
}: {
  result: FinishSprintResult;
  answers: SubmitSprintAnswerResult[];
  items: SprintItemView[];
  studySessionId: string | null;
  onAgain: () => void;
}) {
  return (
    <div className="space-y-4" data-testid="sprint-results" data-study-session-id={studySessionId ?? undefined}>
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">
            <h2>Sprint complete</h2>
          </CardTitle>
          <CardDescription>
            {result.pct >= 80 ? "Sharp recognition — nice work." : result.pct >= 50 ? "Solid. Check the confusions below." : "Tough one. Your confusions show what to review."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <StatTile label="Score" value={<span data-testid="sprint-score">{result.correct}/{result.total}</span>} hint={`${result.pct}%`} />
            <StatTile label="Avg response" value={formatResponseMs(result.avgResponseMs)} />
            <StatTile label="Minutes" value={result.minutes} />
            <StatTile label="Patterns" value={result.byPattern.length} />
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button onClick={onAgain} autoFocus>
              <RotateCcwIcon data-icon="inline-start" />
              New sprint
            </Button>
            <Button variant="outline" asChild>
              <Link href="/sprints/stats">All my sprint stats</Link>
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>By pattern (this sprint)</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <PatternAccuracyList rows={result.byPattern} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Your confusion map</h2>
            </CardTitle>
            <CardDescription>Actual pattern → what you picked, across all your sprints.</CardDescription>
          </CardHeader>
          <CardContent>
            <ConfusionMap pairs={result.confusions} />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>
            <h2>Items</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ol className="divide-y">
            {answers.map((a, i) => {
              const Icon = a.correct ? CheckIcon : a.chosenPatternId === null ? MinusIcon : XIcon;
              return (
                <li key={a.attemptId} className="flex items-start gap-3 py-2.5 text-sm">
                  <Icon
                    className={cn("mt-0.5 size-4 shrink-0", a.correct ? "text-success" : "text-destructive")}
                    aria-label={a.correct ? "correct" : a.chosenPatternId === null ? "unanswered" : "wrong"}
                  />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="line-clamp-2 text-pretty">{items[i]?.summary}</p>
                    <p className="text-xs text-muted-foreground">
                      {a.answer.patternName} · <span className="font-mono">{a.answer.complexity ?? a.answer.complexityText}</span>
                      {a.answer.dataStructure ? ` · ${a.answer.dataStructure}` : ""}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
        </CardContent>
      </Card>
    </div>
  );
}
