"use client";

import { useState, useTransition } from "react";
import { CodeIcon, UsersIcon } from "lucide-react";
import { toast } from "sonner";

import { CodeEditor, CodeEditorSkeleton, LanguageBadge, UserLink, formatDuration } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { Language } from "@/lib/language";
import type { AttemptOutcome } from "@/types";

import { getFriendSolutionCodeAction } from "../actions";
import { OutcomeBadge } from "./outcome-badge";

export type FriendSolutionRow = {
  attemptId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  language: Language;
  outcome: AttemptOutcome;
  durationSeconds: number;
  keyInsight: string | null;
};

/** Friends' latest solves (no code until opened; the code is re-authorised server-side). */
export function FriendSolutionsList({ solutions }: { solutions: FriendSolutionRow[] }) {
  const [selected, setSelected] = useState<FriendSolutionRow | null>(null);
  const [code, setCode] = useState<{ attemptId: string; language: Language; code: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  if (solutions.length === 0) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
        <UsersIcon className="size-4 shrink-0" aria-hidden />
        No friends have shared a solve of this problem yet.
      </div>
    );
  }

  function open(row: FriendSolutionRow) {
    setSelected(row);
    setCode(null);
    startTransition(async () => {
      try {
        const result = await getFriendSolutionCodeAction(row.attemptId);
        if (!result) {
          toast.error("That solution isn't available.");
          setSelected(null);
          return;
        }
        setCode(result);
      } catch {
        toast.error("Couldn't load that solution.");
        setSelected(null);
      }
    });
  }

  return (
    <>
      <ul className="divide-y rounded-xl ring-1 ring-foreground/10" aria-label="Friends' solutions">
        {solutions.map((s) => (
          <li key={s.attemptId} className="space-y-2 p-3" data-testid="friend-solution">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <UserLink username={s.username} displayName={s.displayName} avatarUrl={s.avatarUrl} size="xs" />
              <LanguageBadge language={s.language} />
              <OutcomeBadge outcome={s.outcome} />
              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                {formatDuration(s.durationSeconds)}
              </span>
              <Button type="button" variant="outline" size="sm" className="ml-auto" onClick={() => open(s)}>
                <CodeIcon data-icon="inline-start" />
                View code
              </Button>
            </div>
            {s.keyInsight ? <p className="text-sm text-pretty">{s.keyInsight}</p> : null}
          </li>
        ))}
      </ul>
      <Dialog open={selected !== null} onOpenChange={(o) => (o ? null : setSelected(null))}>
        <DialogContent className="sm:max-w-3xl">
          {selected ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex flex-wrap items-center gap-2">
                  {selected.displayName}&apos;s solution
                  <LanguageBadge language={selected.language} />
                </DialogTitle>
                <DialogDescription>{selected.keyInsight ?? "Read-only"}</DialogDescription>
              </DialogHeader>
              {code && !isPending ? (
                <CodeEditor
                  language={code.language}
                  value={code.code}
                  readOnly
                  height="min(60vh, 480px)"
                  ariaLabel="Friend's code (read-only)"
                />
              ) : (
                <div className="h-60 overflow-hidden rounded-lg border">
                  <CodeEditorSkeleton />
                </div>
              )}
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
