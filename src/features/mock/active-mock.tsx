"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FlagIcon, Loader2Icon, TimerIcon } from "lucide-react";
import { toast } from "sonner";

import { formatDuration, LanguageBadge } from "@/components/shared";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import type { Language } from "@/lib/language";
import { cn } from "@/lib/utils";
import type { MockResult } from "@/types";

import { finishMockAction } from "./actions";
import { mockScore, remainingSeconds } from "./core";
import { MockProblemCard } from "./mock-problem-card";
import type { MockProblem } from "./queries";
import { endMockStudySession, ensureMockStudySession } from "./study-session";

export type ActiveMockProps = {
  mockId: string;
  language: Language;
  /** ISO timestamp from the server. */
  startedAt: string;
  timeLimitMinutes: number;
  /** Server clock (ms) at render, used to correct client clock skew. */
  serverNow: number;
  problems: MockProblem[];
  results: MockResult[];
  /** Saved code per problem id (for resuming). */
  codeByProblem: Record<string, string>;
};

// Problem pages show pattern badges, so they spoil the mock too.
const GUARDED_PATHS = /^\/(patterns|drills|problems)(\/|$)/;
const LEAVE_MESSAGE = "You're in the middle of a mock. Opening patterns or problem pages defeats the point — leave anyway?";

// Client clock skew relative to the server (ms), set once per mount.
let skewMs = 0;
function subscribeClock(cb: () => void) {
  const id = window.setInterval(cb, 1000);
  document.addEventListener("visibilitychange", cb);
  return () => {
    window.clearInterval(id);
    document.removeEventListener("visibilitychange", cb);
  };
}
const clockSnapshot = () => Math.floor((Date.now() + skewMs) / 1000) * 1000;

/** While mounted: warn before opening /patterns or /drills links and before unloading the page. */
function useLeaveGuard(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0) return;
      const anchor = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;
      let url: URL;
      try {
        url = new URL(anchor.href, window.location.href);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin || !GUARDED_PATHS.test(url.pathname)) return;
      if (!window.confirm(LEAVE_MESSAGE)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    document.addEventListener("click", onClick, true);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [active]);
}

export function ActiveMock({
  mockId,
  language,
  startedAt,
  timeLimitMinutes,
  serverNow,
  problems,
  results: initialResults,
  codeByProblem,
}: ActiveMockProps) {
  const router = useRouter();
  const [results, setResults] = useState<MockResult[]>(initialResults);
  const [finishing, startFinishing] = useTransition();
  const [finished, setFinished] = useState(false);
  const finishRequested = useRef(false);
  const start = new Date(startedAt);

  useEffect(() => {
    skewMs = serverNow - Date.now();
  }, [serverNow]);

  const now = useSyncExternalStore(subscribeClock, clockSnapshot, () => serverNow);
  const remaining = remainingSeconds(start, timeLimitMinutes, new Date(now));
  const elapsed = timeLimitMinutes * 60 - remaining;

  useLeaveGuard(!finished);

  useEffect(() => {
    ensureMockStudySession(mockId);
  }, [mockId]);

  const finish = useCallback(
    (reason: "manual" | "timeout") => {
      if (finishRequested.current) return;
      finishRequested.current = true;
      startFinishing(async () => {
        const res = await finishMockAction(mockId);
        if (!res.ok) {
          finishRequested.current = false;
          toast.error(res.error);
          return;
        }
        setFinished(true);
        await endMockStudySession(mockId);
        if (reason === "timeout") toast.info("Time's up — mock finished.");
        else toast.success(`Mock finished: ${res.solved}/${res.total} solved`);
        router.refresh();
      });
    },
    [mockId, router],
  );

  useEffect(() => {
    if (remaining <= 0) finish("timeout");
  }, [remaining, finish]);

  const savedSeconds = (exceptId: string) =>
    results.filter((r) => r.problemId !== exceptId).reduce((sum, r) => sum + (r.durationSeconds ?? 0), 0);

  const onSaved = (entry: MockResult) =>
    setResults((prev) => {
      const others = prev.filter((r) => r.problemId !== entry.problemId);
      return [...others, entry];
    });

  const { total } = mockScore(
    problems.map((p) => p.id),
    results,
  );
  const doneCount = results.filter((r) => r.attemptId).length;
  const warning = remaining <= 300;

  return (
    <div className="space-y-4">
      <div className="sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-20 -mx-4 md:top-0 flex flex-wrap items-center justify-between gap-3 border-b bg-background/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-xl sm:border">
        <div className="flex items-center gap-3">
          <div
            className={cn(
              "inline-flex h-9 items-center gap-2 rounded-lg border bg-card px-3",
              warning && "border-warning/50 bg-warning/10",
              remaining === 0 && "border-destructive/50 bg-destructive/10",
            )}
          >
            <TimerIcon className="size-4 text-muted-foreground" aria-hidden />
            <span role="timer" aria-label="Mock time remaining" className="font-mono text-base font-medium tabular-nums">
              {formatDuration(remaining)}
            </span>
          </div>
          <LanguageBadge language={language} />
          <span className="text-sm text-muted-foreground">
            {doneCount}/{total} done
          </span>
        </div>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button disabled={finishing || finished}>
              {finishing ? <Loader2Icon className="animate-spin" /> : <FlagIcon />}
              Finish mock
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Finish the mock?</AlertDialogTitle>
              <AlertDialogDescription>
                {doneCount < total
                  ? `${total - doneCount} problem${total - doneCount === 1 ? " isn't" : "s aren't"} marked done and will count as failed.`
                  : "All problems are marked done."}{" "}
                Patterns are revealed in the debrief.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep going</AlertDialogCancel>
              <AlertDialogAction onClick={() => finish("manual")}>Finish mock</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>

      <div className="space-y-4">
        {problems.map((problem, index) => (
          <MockProblemCard
            key={problem.id}
            mockId={mockId}
            index={index}
            problem={problem}
            language={language}
            result={results.find((r) => r.problemId === problem.id)}
            initialCode={codeByProblem[problem.id]}
            fallbackSeconds={() => Math.max(0, elapsed - savedSeconds(problem.id))}
            disabled={finishing || finished}
            onSaved={onSaved}
          />
        ))}
      </div>
    </div>
  );
}
