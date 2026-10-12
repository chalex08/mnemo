"use client";

import Link from "next/link";
import { problemHref } from "@/lib/links";
import { useState, useTransition } from "react";
import { CodeIcon } from "lucide-react";
import { toast } from "sonner";

import { CodeEditor, DifficultyBadge, formatDuration, LanguageBadge } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { loadSharedSolution } from "../../actions/profile";
import type { SharedSolution, SolvedProblem } from "../../profile/queries";

export type SolvedProblemsProps = {
  ownerId: string;
  ownerName: string;
  problems: SolvedProblem[];
  /** Whether solution code may be shown (own profile, or the owner shares solutions with friends). */
  canViewCode: boolean;
};

const OUTCOME_LABEL = { solved_clean: "Clean", solved_hints: "With hints" } as const;

export function SolvedProblems({ ownerId, ownerName, problems, canViewCode }: SolvedProblemsProps) {
  const [open, setOpen] = useState<{ problem: SolvedProblem; solution: SharedSolution } | null>(null);
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const viewCode = (problem: SolvedProblem) => {
    const key = `${problem.problemId}:${problem.language}`;
    setLoadingKey(key);
    startTransition(async () => {
      try {
        const solution = await loadSharedSolution({ ownerId, problemId: problem.problemId, language: problem.language });
        if (solution) setOpen({ problem, solution });
        else toast.error("That solution isn't shared");
      } catch {
        toast.error("Couldn't load the solution");
      } finally {
        setLoadingKey(null);
      }
    });
  };

  if (problems.length === 0) {
    return <p className="text-sm text-muted-foreground">No problems solved yet.</p>;
  }

  return (
    <>
      <ul className="divide-y rounded-lg border" data-testid="solved-problems">
        {problems.map((p) => {
          const key = `${p.problemId}:${p.language}`;
          return (
            <li key={key} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2.5">
              <Link
                href={problemHref(p.slug, { language: p.language })}
                className="min-w-0 flex-1 basis-40 truncate font-medium hover:underline"
              >
                {p.title}
              </Link>
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                <DifficultyBadge difficulty={p.difficulty} />
                <LanguageBadge language={p.language} />
                <span>{OUTCOME_LABEL[p.bestOutcome]}</span>
                <span aria-label="fastest time">· {formatDuration(p.fastestSeconds)}</span>
              </div>
              {canViewCode ? (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={loadingKey === key}
                  onClick={() => viewCode(p)}
                  aria-label={`View ${ownerName}'s ${p.title} solution`}
                >
                  <CodeIcon /> Code
                </Button>
              ) : null}
            </li>
          );
        })}
      </ul>
      {!canViewCode ? (
        <p className="mt-2 text-xs text-muted-foreground">{ownerName} keeps their solution code private.</p>
      ) : null}

      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="sm:max-w-3xl">
          {open ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex flex-wrap items-center gap-2">
                  {open.problem.title} <LanguageBadge language={open.solution.language} />
                </DialogTitle>
                <DialogDescription>
                  {ownerName}&apos;s latest solve · {OUTCOME_LABEL[open.solution.outcome as keyof typeof OUTCOME_LABEL] ?? open.solution.outcome} in{" "}
                  {formatDuration(open.solution.durationSeconds)}
                </DialogDescription>
              </DialogHeader>
              <CodeEditor language={open.solution.language} value={open.solution.code} readOnly height={360} />
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
