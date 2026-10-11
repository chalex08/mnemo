"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { endStudySession, startStudySession } from "@/lib/sessions";

import {
  finishSprintAction,
  startSprintAction,
  type FinishSprintResult,
  type SubmitSprintAnswerResult,
} from "../actions";
import type { SprintTimeLimit } from "../core";
import type { PickerPattern } from "./pattern-picker";
import { SprintResults } from "./sprint-results";
import { SprintRunner, type SprintItemView } from "./sprint-runner";
import { SprintSetup, type SetupPattern, type SprintConfig } from "./sprint-setup";

type Phase =
  | { kind: "setup" }
  | { kind: "running"; items: SprintItemView[]; requested: number; timeLimitSeconds: SprintTimeLimit; runId: number }
  | { kind: "finishing" }
  | {
      kind: "results";
      result: FinishSprintResult;
      answers: SubmitSprintAnswerResult[];
      items: SprintItemView[];
      studySessionId: string | null;
    };

type SessionHandle = { promise: Promise<{ id: string } | null>; ended: boolean };

/**
 * Client state machine for /sprints: setup → running → results.
 * `aside` (server-rendered panels: friends' best, my stats) is shown next to the setup form only.
 */
export function SprintApp({
  pickerPatterns,
  setupPatterns,
  totalItems,
  aside,
}: {
  /** Every pattern (answer choices). */
  pickerPatterns: PickerPattern[];
  /** Patterns that have recognition items (scope choices). */
  setupPatterns: SetupPattern[];
  totalItems: number;
  aside?: React.ReactNode;
}) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>({ kind: "setup" });
  const [starting, startTransition] = useTransition();
  const sessionRef = useRef<SessionHandle | null>(null);

  function beginSession() {
    sessionRef.current = {
      promise: startStudySession("sprint").catch(() => null),
      ended: false,
    };
  }

  async function endSession(): Promise<string | null> {
    const handle = sessionRef.current;
    if (!handle) return null;
    const s = await handle.promise;
    if (s && !handle.ended) {
      handle.ended = true;
      await endStudySession(s.id).catch(() => undefined);
    }
    return s?.id ?? null;
  }

  // Best effort: close an open session when leaving the page mid-sprint.
  useEffect(() => {
    return () => {
      const handle = sessionRef.current;
      if (handle && !handle.ended) {
        handle.ended = true;
        void handle.promise.then((s) => (s ? endStudySession(s.id) : undefined)).catch(() => undefined);
      }
    };
  }, []);

  function start(config: SprintConfig) {
    startTransition(async () => {
      try {
        const res = await startSprintAction(config);
        if (res.items.length === 0) {
          toast.info("No recognition items match that selection yet.");
          return;
        }
        beginSession();
        setPhase({
          kind: "running",
          items: res.items,
          requested: res.requested,
          timeLimitSeconds: config.timeLimitSeconds,
          runId: Date.now(),
        });
      } catch {
        toast.error("Couldn't start the sprint — try again.");
      }
    });
  }

  async function finish(answers: SubmitSprintAnswerResult[], items: SprintItemView[]) {
    setPhase({ kind: "finishing" });
    const studySessionId = await endSession();
    try {
      const result = await finishSprintAction({ attemptIds: answers.map((a) => a.attemptId) });
      setPhase({ kind: "results", result, answers, items, studySessionId });
      router.refresh();
    } catch {
      toast.error("Couldn't save the sprint result.");
      setPhase({ kind: "setup" });
    }
  }

  async function quit() {
    await endSession();
    setPhase({ kind: "setup" });
  }

  switch (phase.kind) {
    case "running":
      return (
        <SprintRunner
          key={phase.runId}
          items={phase.items}
          requested={phase.requested}
          patterns={pickerPatterns}
          timeLimitSeconds={phase.timeLimitSeconds}
          onDone={(answers) => void finish(answers, phase.items)}
          onQuit={() => void quit()}
        />
      );
    case "finishing":
      return (
        <p className="py-12 text-center text-sm text-muted-foreground" role="status">
          Scoring your sprint…
        </p>
      );
    case "results":
      return (
        <SprintResults
          result={phase.result}
          answers={phase.answers}
          items={phase.items}
          studySessionId={phase.studySessionId}
          onAgain={() => setPhase({ kind: "setup" })}
        />
      );
    default:
      return (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
          <SprintSetup patterns={setupPatterns} totalItems={totalItems} pending={starting} onStart={start} />
          {aside ? <div className="space-y-4">{aside}</div> : null}
        </div>
      );
  }
}
