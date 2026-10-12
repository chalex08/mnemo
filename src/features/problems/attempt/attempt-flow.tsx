"use client";

/**
 * "Read-then-recall" attempt flow for one problem (client state machine):
 *
 *   idle → solving (countdown) → outcome → details (code, key insight, notes, mistake)
 *        → [read_solution / failed only] recall (rewrite from memory) → compare (diff) → save → done
 *
 * While an attempt is in progress, `children` (history, past insights, friends) are not rendered.
 * The saved `code` is the solution as typed in the details step for solves, and the
 * from-memory recall for read_solution / failed (the reference is only used for the diff).
 */
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangleIcon, ExternalLinkIcon, LightbulbIcon, PlayIcon, RepeatIcon } from "lucide-react";
import { toast } from "sonner";

import { CodeDiff, CodeEditor, LanguageBadge, LanguageSwitcher, Timer, formatDuration } from "@/components/shared";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { LANGUAGES, type Language } from "@/lib/language";
import { endStudySession, startStudySession } from "@/lib/sessions";
import { useLanguage } from "@/lib/use-language";
import { cn } from "@/lib/utils";
import type { AttemptOutcome } from "@/types";

import { saveAttemptAction, type SaveAttemptResult } from "../actions";
import {
  ATTEMPT_OUTCOMES,
  clampDurationSeconds,
  KEY_INSIGHT_MAX,
  needsRecall,
  NOTES_MAX,
  OUTCOME_DESCRIPTIONS,
  OUTCOME_LABELS,
  sessionKindFor,
  suggestedOtherLanguage,
} from "../attempt-logic";
import { LocalDate } from "../detail/local-date";
import { OutcomeBadge } from "../detail/outcome-badge";
import { EMPTY_MISTAKE, MistakeFields, type MistakeDraft } from "./mistake-fields";

type Phase = "idle" | "solving" | "outcome" | "details" | "recall" | "compare" | "done";

export type AttemptFlowStatus = { attemptCount: number; due: boolean; solved: boolean };

export type AttemptFlowProps = {
  problem: { id: string; url: string; patterns: { id: string; name: string }[] };
  statuses: Record<Language, AttemptFlowStatus>;
  timerMinutes: number;
  /** Language to start in (from ?language= or a challenge); defaults to the global language. */
  initialLanguage?: Language;
  /** Hidden while an attempt is in progress (history, insights, friends). */
  children?: React.ReactNode;
};

export function AttemptFlow({ problem, statuses, timerMinutes, initialLanguage, children }: AttemptFlowProps) {
  const router = useRouter();
  const { language: globalLanguage } = useLanguage();
  const [language, setLanguage] = useState<Language>(initialLanguage ?? globalLanguage);
  const [phase, setPhase] = useState<Phase>("idle");
  const [expired, setExpired] = useState(false);
  const [durationSeconds, setDurationSeconds] = useState(0);
  const [outcome, setOutcome] = useState<AttemptOutcome | null>(null);
  const [code, setCode] = useState("");
  const [recallCode, setRecallCode] = useState("");
  const [keyInsight, setKeyInsight] = useState("");
  const [notes, setNotes] = useState("");
  const [mistake, setMistake] = useState<MistakeDraft>(EMPTY_MISTAKE);
  const [result, setResult] = useState<SaveAttemptResult | null>(null);
  const [savedCode, setSavedCode] = useState("");
  const [isSaving, startSaving] = useTransition();

  const startedAtRef = useRef(0);
  const sessionRef = useRef<Promise<string | undefined> | null>(null);
  /** Session id to end if the attempt is abandoned (cleared once saved). */
  const openSessionRef = useRef<string | undefined>(undefined);

  useEffect(
    () => () => {
      // Best effort: end a session left open by navigating away mid-attempt.
      if (openSessionRef.current) void endStudySession(openSessionRef.current).catch(() => {});
    },
    [],
  );

  const inProgress = phase !== "idle" && phase !== "done";
  const suggestion = suggestedOtherLanguage({ cpp: statuses.cpp.solved, python: statuses.python.solved });

  function start(lang: Language) {
    setLanguage(lang);
    setPhase("solving");
    setExpired(false);
    setOutcome(null);
    setCode("");
    setRecallCode("");
    setKeyInsight("");
    setNotes("");
    setMistake(EMPTY_MISTAKE);
    setResult(null);
    startedAtRef.current = Date.now();
    const s = statuses[lang];
    const kind = sessionKindFor({ itemDue: s.due, attemptedBeforeInLanguage: s.attemptCount > 0 });
    sessionRef.current = startStudySession(kind)
      .then((session) => {
        openSessionRef.current = session.id;
        return session.id;
      })
      .catch(() => undefined);
  }

  function cancel() {
    const id = openSessionRef.current;
    openSessionRef.current = undefined;
    sessionRef.current = null;
    if (id) void endStudySession(id).catch(() => {});
    setPhase("idle");
  }

  function finishSolving() {
    setDurationSeconds(clampDurationSeconds((Date.now() - startedAtRef.current) / 1000));
    setPhase("outcome");
  }

  const insightError =
    keyInsight.trim().length === 0
      ? "Add a one-line key insight."
      : keyInsight.trim().length > KEY_INSIGHT_MAX
        ? `Keep it under ${KEY_INSIGHT_MAX} characters.`
        : null;

  function save() {
    if (!outcome || insightError) return;
    const finalCode = needsRecall(outcome) ? recallCode : code;
    if (needsRecall(outcome) && finalCode.trim().length === 0) {
      toast.error("Rewrite the solution from memory first.");
      return;
    }
    startSaving(async () => {
      try {
        const studySessionId = (await sessionRef.current) ?? undefined;
        const res = await saveAttemptAction({
          problemId: problem.id,
          language,
          outcome,
          code: finalCode,
          keyInsight: keyInsight.trim(),
          notes: notes.trim() || undefined,
          durationSeconds,
          studySessionId,
          mistake: mistake.enabled
            ? { category: mistake.category, patternId: mistake.patternId || null, note: mistake.note.trim() }
            : undefined,
        });
        openSessionRef.current = undefined;
        sessionRef.current = null;
        setSavedCode(finalCode);
        setResult(res);
        setPhase("done");
        toast.success("Attempt saved");
      } catch {
        toast.error("Couldn't save your attempt. Please try again.");
      }
    });
  }

  function done() {
    setPhase("idle");
    setResult(null);
    router.refresh();
  }

  const timerSeconds = Math.max(1, timerMinutes) * 60;
  const languageName = LANGUAGES[language].displayName;

  return (
    <div className="space-y-6">
      {phase === "idle" ? (
        <Card>
          <CardHeader>
            <CardTitle>Attempt this problem</CardTitle>
            <CardDescription>
              {timerMinutes}-minute timer. Solve it on LeetCode, then log how it went.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-2">
            <LanguageSwitcher variant="item" value={language} onChange={setLanguage} />
            <Button type="button" onClick={() => start(language)}>
              <PlayIcon data-icon="inline-start" />
              Start attempt
            </Button>
            {suggestion ? (
              <Button type="button" variant="outline" onClick={() => start(suggestion)}>
                <RepeatIcon data-icon="inline-start" />
                Solve in {LANGUAGES[suggestion].displayName}
              </Button>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {inProgress ? (
        <Card data-testid="attempt-in-progress">
          <CardHeader className="gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2">
                Attempt in progress <LanguageBadge language={language} />
              </CardTitle>
              <div className="flex items-center gap-2">
                {phase === "solving" ? (
                  <Timer
                    mode="countdown"
                    durationSeconds={timerSeconds}
                    autoStart
                    hideControls
                    onExpire={() => setExpired(true)}
                  />
                ) : (
                  <span className="font-mono text-sm text-muted-foreground tabular-nums">
                    {formatDuration(durationSeconds)}
                  </span>
                )}
                <Button type="button" variant="ghost" size="sm" onClick={cancel} disabled={isSaving}>
                  Cancel
                </Button>
              </div>
            </div>
            <StepIndicator phase={phase} recall={outcome ? needsRecall(outcome) : false} />
          </CardHeader>
          <CardContent className="space-y-4">
            {phase === "solving" ? (
              <>
                {expired ? (
                  <Alert variant="destructive" className="border-destructive/50 py-3">
                    <AlertTriangleIcon />
                    <AlertTitle className="text-base">
                      Time&apos;s up — read the solution on LeetCode, then come back.
                    </AlertTitle>
                    <AlertDescription>
                      <a
                        href={problem.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-medium underline underline-offset-4"
                      >
                        Open on LeetCode <ExternalLinkIcon className="size-3.5" aria-hidden />
                      </a>
                    </AlertDescription>
                  </Alert>
                ) : (
                  <p className="text-sm text-muted-foreground text-pretty">
                    Work it out on{" "}
                    <a href={problem.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
                      LeetCode
                    </a>{" "}
                    (or sketch here). Click &ldquo;I&apos;m done&rdquo; whenever you&apos;ve finished.
                  </p>
                )}
                <CodeEditor
                  language={language}
                  value={code}
                  onChange={setCode}
                  height={320}
                  ariaLabel={`Scratchpad (${languageName})`}
                />
                <Button type="button" onClick={finishSolving}>
                  I&apos;m done
                </Button>
              </>
            ) : null}

            {phase === "outcome" ? (
              <fieldset className="space-y-2">
                <legend className="mb-2 text-sm font-medium">How did it go?</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {ATTEMPT_OUTCOMES.map((o) => (
                    <button
                      key={o}
                      type="button"
                      onClick={() => {
                        setOutcome(o);
                        setPhase("details");
                      }}
                      className={cn(
                        "rounded-lg border p-3 text-left transition-colors outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50",
                        outcome === o && "border-primary bg-primary/5",
                      )}
                    >
                      <span className="block font-medium">{OUTCOME_LABELS[o]}</span>
                      <span className="block text-xs text-muted-foreground">{OUTCOME_DESCRIPTIONS[o]}</span>
                    </button>
                  ))}
                </div>
              </fieldset>
            ) : null}

            {phase === "details" && outcome ? (
              <form
                className="space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (insightError) return;
                  if (needsRecall(outcome)) {
                    setRecallCode("");
                    setPhase("recall");
                  } else save();
                }}
              >
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <OutcomeBadge outcome={outcome} />
                  <Button type="button" variant="link" size="sm" className="h-auto p-0" onClick={() => setPhase("outcome")}>
                    Change
                  </Button>
                </div>
                <div className="space-y-1.5">
                  <Label>
                    {needsRecall(outcome) ? `Reference solution (${languageName})` : `Final code (${languageName})`}
                  </Label>
                  {needsRecall(outcome) ? (
                    <p className="text-xs text-muted-foreground">
                      Paste or type the solution you read. Next you&apos;ll rewrite it from memory.
                    </p>
                  ) : null}
                  <CodeEditor
                    language={language}
                    value={code}
                    onChange={setCode}
                    height={320}
                    ariaLabel={`Final code (${languageName})`}
                  />
                </div>
                <InsightFields
                  keyInsight={keyInsight}
                  setKeyInsight={setKeyInsight}
                  notes={notes}
                  setNotes={setNotes}
                  error={keyInsight.length > 0 ? insightError : null}
                />
                <MistakeFields value={mistake} onChange={setMistake} language={language} patterns={problem.patterns} />
                <Button type="submit" disabled={!!insightError || isSaving}>
                  {needsRecall(outcome) ? "Continue to recall" : isSaving ? "Saving…" : "Save attempt"}
                </Button>
              </form>
            ) : null}

            {phase === "recall" ? (
              <div className="space-y-3">
                <Alert>
                  <LightbulbIcon />
                  <AlertTitle>Recall now</AlertTitle>
                  <AlertDescription>
                    Close the solution and rewrite it from memory in {languageName}. This is what gets saved.
                  </AlertDescription>
                </Alert>
                <CodeEditor
                  key="recall"
                  language={language}
                  value={recallCode}
                  onChange={setRecallCode}
                  height={360}
                  ariaLabel={`Recall from memory (${languageName})`}
                />
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" onClick={() => setPhase("details")}>
                    Back
                  </Button>
                  <Button
                    type="button"
                    disabled={recallCode.trim().length === 0}
                    onClick={() => (code.trim() ? setPhase("compare") : save())}
                  >
                    Finish recall
                  </Button>
                </div>
              </div>
            ) : null}

            {phase === "compare" ? (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">Reference (left) vs your recall (right).</p>
                <CodeDiff original={code} modified={recallCode} language={language} height={360} />
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" onClick={() => setPhase("recall")} disabled={isSaving}>
                    Back to recall
                  </Button>
                  <Button type="button" onClick={save} disabled={isSaving}>
                    {isSaving ? "Saving…" : "Save attempt"}
                  </Button>
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {phase === "done" && result ? (
        <AttemptResults result={result} language={language} savedCode={savedCode} onDone={done} />
      ) : null}

      {inProgress ? null : children}
    </div>
  );
}

function InsightFields({
  keyInsight,
  setKeyInsight,
  notes,
  setNotes,
  error,
}: {
  keyInsight: string;
  setKeyInsight: (v: string) => void;
  notes: string;
  setNotes: (v: string) => void;
  error: string | null;
}) {
  return (
    <div className="grid gap-3">
      <div className="space-y-1.5">
        <div className="flex items-baseline justify-between gap-2">
          <Label htmlFor="attempt-key-insight">Key insight</Label>
          <span className="text-xs text-muted-foreground tabular-nums">
            {keyInsight.trim().length}/{KEY_INSIGHT_MAX}
          </span>
        </div>
        <Input
          id="attempt-key-insight"
          value={keyInsight}
          maxLength={KEY_INSIGHT_MAX + 20}
          required
          aria-invalid={error ? true : undefined}
          onChange={(e) => setKeyInsight(e.target.value)}
          placeholder="The one idea that cracks it"
        />
        {error ? <p className="text-xs text-destructive">{error}</p> : null}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="attempt-notes">Notes (optional)</Label>
        <Textarea
          id="attempt-notes"
          value={notes}
          maxLength={NOTES_MAX}
          rows={3}
          onChange={(e) => setNotes(e.target.value)}
        />
      </div>
    </div>
  );
}

const STEPS = [
  { key: "solving", label: "Solve" },
  { key: "outcome", label: "Outcome" },
  { key: "details", label: "Details" },
  { key: "recall", label: "Recall" },
  { key: "compare", label: "Compare" },
] as const;

function StepIndicator({ phase, recall }: { phase: Phase; recall: boolean }) {
  const steps = STEPS.filter((s) => recall || (s.key !== "recall" && s.key !== "compare"));
  const current = steps.findIndex((s) => s.key === phase);
  return (
    <ol className="flex flex-wrap gap-x-3 gap-y-1 text-xs" aria-label="Attempt steps">
      {steps.map((s, i) => (
        <li
          key={s.key}
          aria-current={i === current ? "step" : undefined}
          className={cn(i === current ? "font-medium text-foreground" : "text-muted-foreground")}
        >
          {i + 1}. {s.label}
        </li>
      ))}
    </ol>
  );
}

function AttemptResults({
  result,
  language,
  savedCode,
  onDone,
}: {
  result: SaveAttemptResult;
  language: Language;
  savedCode: string;
  onDone: () => void;
}) {
  const other = result.otherLanguageSolution;
  return (
    <Card data-testid="attempt-results">
      <CardHeader>
        <CardTitle>Attempt saved</CardTitle>
        <CardDescription>Compare with what you knew before.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <section className="space-y-2" aria-labelledby="past-insights-heading">
          <h2 id="past-insights-heading" className="flex items-center gap-2 text-base font-semibold">
            <LightbulbIcon className="size-4 text-warning" aria-hidden />
            Past key insights
          </h2>
          {result.pastInsights.length === 0 ? (
            <p className="text-sm text-muted-foreground">This was your first key insight for this problem.</p>
          ) : (
            <ul className="space-y-2" data-testid="past-insights">
              {result.pastInsights.map((p, i) => (
                <li key={i} className="rounded-lg border bg-muted/40 p-3">
                  <p className="text-base font-medium text-pretty">{p.keyInsight}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <LocalDate date={new Date(p.startedAt)} />
                    <LanguageBadge language={p.language} />
                    <OutcomeBadge outcome={p.outcome} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {other ? (
          <section className="space-y-2" aria-labelledby="side-by-side-heading">
            <h2 id="side-by-side-heading" className="text-base font-semibold">
              Your solutions side by side
            </h2>
            <div className="grid gap-3 md:grid-cols-2" data-testid="side-by-side">
              <div className="min-w-0 space-y-1.5">
                <div className="flex items-center gap-2 text-sm">
                  <LanguageBadge language={other.language} />
                  <span className="text-muted-foreground">
                    Earlier · <LocalDate date={new Date(other.startedAt)} />
                  </span>
                </div>
                <CodeEditor language={other.language} value={other.code} readOnly height={320} ariaLabel="Earlier solution" />
              </div>
              <div className="min-w-0 space-y-1.5">
                <div className="flex items-center gap-2 text-sm">
                  <LanguageBadge language={language} />
                  <span className="text-muted-foreground">Just now</span>
                </div>
                <CodeEditor language={language} value={savedCode} readOnly height={320} ariaLabel="New solution" />
              </div>
            </div>
          </section>
        ) : null}

        <Button type="button" onClick={onDone}>
          Done
        </Button>
      </CardContent>
    </Card>
  );
}
