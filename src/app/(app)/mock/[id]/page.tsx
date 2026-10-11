// OWNED BY: Mock interview session (feature 5 — mock assessments)
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { z } from "zod";

import { formatDuration, LanguageBadge, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ActiveMock } from "@/features/mock/active-mock";
import { elapsedMockSeconds, mockScore, parseGuessNote } from "@/features/mock/core";
import { MockDebrief, type DebriefProblem } from "@/features/mock/mock-debrief";
import {
  getAllPatternOptions,
  getMockAttempts,
  getMockForUser,
  getMockProblems,
  getPatternsForProblems,
} from "@/features/mock/queries";
import { getCurrentUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Mock interview" };

export default async function MockSessionPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  const { id } = await params;
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) notFound();
  const mock = await getMockForUser(user.id, parsed.data);
  if (!mock) notFound();

  const attemptIds = mock.results.flatMap((r) => (r.attemptId ? [r.attemptId] : []));
  const [problems, attemptRows] = await Promise.all([
    getMockProblems(mock.problemIds),
    getMockAttempts(user.id, attemptIds),
  ]);
  const attemptsById = new Map(attemptRows.map((a) => [a.id, a]));
  const back = (
    <Button variant="ghost" size="sm" asChild>
      <Link href="/mock">
        <ArrowLeftIcon /> All mocks
      </Link>
    </Button>
  );

  if (!mock.endedAt) {
    // Active: no pattern data is loaded or passed to the client.
    const codeByProblem: Record<string, string> = {};
    for (const r of mock.results) {
      const a = r.attemptId ? attemptsById.get(r.attemptId) : undefined;
      if (a) codeByProblem[r.problemId] = a.code;
    }
    return (
      <>
        <PageHeader
          title="Mock in progress"
          description="Work through the problems on LeetCode, then mark each one done. Patterns stay hidden until the end."
          actions={back}
        />
        <ActiveMock
          mockId={mock.id}
          language={mock.language}
          startedAt={mock.startedAt.toISOString()}
          timeLimitMinutes={mock.timeLimitMinutes}
          serverNow={new Date().getTime()}
          problems={problems}
          results={mock.results}
          codeByProblem={codeByProblem}
        />
      </>
    );
  }

  const [patternsByProblem, patternOptions] = await Promise.all([
    getPatternsForProblems(mock.problemIds),
    getAllPatternOptions(),
  ]);
  const debriefProblems: DebriefProblem[] = problems.map((p) => {
    const result = mock.results.find((r) => r.problemId === p.id);
    const a = result?.attemptId ? attemptsById.get(result.attemptId) : undefined;
    return {
      id: p.id,
      title: p.title,
      url: p.url,
      difficulty: p.difficulty,
      patterns: patternsByProblem.get(p.id) ?? [],
      attempt: a
        ? {
            id: a.id,
            outcome: a.outcome,
            durationSeconds: a.durationSeconds,
            code: a.code,
            keyInsight: a.keyInsight,
            guess: parseGuessNote(a.notes),
          }
        : null,
    };
  });
  const { solved, total } = mockScore(mock.problemIds, mock.results);
  const seconds = elapsedMockSeconds(mock.startedAt, mock.endedAt, mock.timeLimitMinutes);

  return (
    <>
      <PageHeader title="Mock debrief" description="Patterns revealed. Note what you guessed and the key insight." actions={back} />
      <Card className="mb-4">
        <CardContent className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <div>
            <p className="text-xs text-muted-foreground">Score</p>
            <p className="text-2xl font-semibold tabular-nums" data-testid="mock-score">
              {solved}/{total}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Total time</p>
            <p className="text-2xl font-semibold tabular-nums">{formatDuration(seconds)}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Limit</p>
            <p className="text-2xl font-semibold tabular-nums">{mock.timeLimitMinutes}m</p>
          </div>
          <LanguageBadge language={mock.language} className="ml-auto" />
        </CardContent>
      </Card>
      <MockDebrief mockId={mock.id} language={mock.language} problems={debriefProblems} patternOptions={patternOptions} />
    </>
  );
}
