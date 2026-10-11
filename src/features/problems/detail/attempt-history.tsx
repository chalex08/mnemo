"use client";

import { useState, useTransition } from "react";
import { ChevronDownIcon, ChevronRightIcon, HistoryIcon } from "lucide-react";
import { toast } from "sonner";

import { CodeEditor, EmptyState, LanguageBadge, formatDuration } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { Language } from "@/lib/language";
import type { AttemptOutcome } from "@/types";

import { getMyAttemptDetailAction } from "../actions";
import type { MyAttemptDetail } from "../detail-queries";
import { LocalDate } from "./local-date";
import { OutcomeBadge } from "./outcome-badge";

export type HistoryAttempt = {
  id: string;
  language: Language;
  outcome: AttemptOutcome;
  startedAt: Date;
  durationSeconds: number;
  isMock: boolean;
  hasDetails: boolean;
};

/**
 * My attempts on this problem, newest first. Insight, notes and code load on demand, so past key
 * insights are never in the page payload while a redo is in progress.
 */
export function AttemptHistory({ attempts }: { attempts: HistoryAttempt[] }) {
  if (attempts.length === 0) {
    return (
      <EmptyState
        icon={HistoryIcon}
        title="No attempts yet"
        description="Start an attempt to build your history for this problem."
      />
    );
  }
  return (
    <ol className="divide-y rounded-xl ring-1 ring-foreground/10" aria-label="Attempt history">
      {attempts.map((a) => (
        <AttemptRow key={a.id} attempt={a} />
      ))}
    </ol>
  );
}

function AttemptRow({ attempt }: { attempt: HistoryAttempt }) {
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState<MyAttemptDetail | null>(null);
  const [isPending, startTransition] = useTransition();

  function toggle() {
    if (open) return setOpen(false);
    setOpen(true);
    if (detail) return;
    startTransition(async () => {
      try {
        setDetail(await getMyAttemptDetailAction(attempt.id));
      } catch {
        toast.error("Couldn't load this attempt.");
        setOpen(false);
      }
    });
  }

  const hasCode = (detail?.code.trim().length ?? 0) > 0;
  return (
    <li className="space-y-2 p-3" data-testid="attempt-row">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <span className="text-muted-foreground">
          <LocalDate date={attempt.startedAt} />
        </span>
        <LanguageBadge language={attempt.language} />
        <OutcomeBadge outcome={attempt.outcome} />
        {attempt.isMock ? <Badge variant="secondary">Mock</Badge> : null}
        <span className="font-mono text-xs text-muted-foreground tabular-nums">
          {formatDuration(attempt.durationSeconds)}
        </span>
      </div>
      {attempt.hasDetails ? (
        <div className="space-y-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="-ml-2"
            aria-expanded={open}
            onClick={toggle}
          >
            {open ? <ChevronDownIcon data-icon="inline-start" /> : <ChevronRightIcon data-icon="inline-start" />}
            {open ? "Hide details" : "Show insight & code"}
          </Button>
          {open && isPending ? <Skeleton className="h-16 w-full" /> : null}
          {open && detail ? (
            <>
              {detail.keyInsight ? <p className="text-sm font-medium text-pretty">{detail.keyInsight}</p> : null}
              {detail.notes ? (
                <p className="text-sm whitespace-pre-wrap text-muted-foreground text-pretty">{detail.notes}</p>
              ) : null}
              {hasCode ? (
                <CodeEditor
                  language={detail.language}
                  value={detail.code}
                  readOnly
                  height={260}
                  ariaLabel="Attempt code (read-only)"
                />
              ) : null}
            </>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}
