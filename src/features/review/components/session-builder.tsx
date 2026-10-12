"use client";

import { CheckCircle2Icon, CircleIcon, ListChecksIcon, Loader2Icon, RotateCcwIcon, TimerIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState, useTransition } from "react";
import { toast } from "sonner";

import { LanguageBadge, LanguageSwitcher } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LANGUAGES, type Language } from "@/lib/language";
import { useLanguage } from "@/lib/use-language";
import { cn } from "@/lib/utils";

import { getRecognitionSprintItemsAction } from "../actions";
import { buildSessionPlanAction, getPlanProgressAction, type BuiltPlan } from "../plan-actions";
import type { PlanLanguage, PlanStep } from "../plan-types";
import { formatEstimate } from "../planner";
import type { PatternOption, QueueRecognition } from "../types";
import { ProgressBar } from "./progress-bar";
import { RecognitionReview } from "./recognition-review";
import { useStudySession } from "./use-study-session";

const PRESETS = [20, 45, 90] as const;
const LANGUAGE_CHOICES: { value: PlanLanguage; label: string }[] = [
  { value: "cpp", label: LANGUAGES.cpp.displayName },
  { value: "python", label: LANGUAGES.python.displayName },
  { value: "both", label: "Both" },
];

/** Where inline steps are done on /today (ids of the queue sections). */
const INLINE_ANCHORS: Partial<Record<string, string>> = {
  "review:flashcards": "#review-flashcards",
  "review:recognition": "#review-recognition",
};

type StoredPlan = { plan: BuiltPlan; manual: string[] };

/** Browser-local YYYY-MM-DD: a plan lasts for the local day it was built on. */
function localDateKey(): string {
  return new Date().toLocaleDateString("en-CA");
}

function readStored(key: string): StoredPlan | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as StoredPlan) : null;
  } catch {
    return null;
  }
}

function writeStored(key: string, value: StoredPlan | null) {
  try {
    if (value) localStorage.setItem(key, JSON.stringify(value));
    else localStorage.removeItem(key);
  } catch {
    // Storage unavailable (private mode); the plan just won't survive a reload.
  }
}

/** Switches the language of a new-problem step (its href carries `language=`). */
function withLanguage(step: PlanStep, language: Language): PlanStep {
  return {
    ...step,
    language,
    id: step.problemId ? `new:${step.problemId}:${language}` : step.id,
    href: step.href?.replace(/language=(cpp|python)/, `language=${language}`) ?? null,
  };
}

/**
 * "Build a session" (feature 8): pick minutes + language, get an ordered checklist from the
 * planner, and track completion. The plan is kept in localStorage for the local day; completion
 * comes from the database (refreshed on focus) plus manual check-offs.
 */
export function SessionBuilder({ userId, patterns }: { userId: string; patterns: PatternOption[] }) {
  const { language: globalLanguage } = useLanguage();
  const storagePrefix = `mnemo:session-plan:${userId}`;
  const [minutes, setMinutes] = useState<number>(45);
  const [language, setLanguage] = useState<PlanLanguage>(globalLanguage);
  const [plan, setPlan] = useState<BuiltPlan | null>(null);
  const [manual, setManual] = useState<string[]>([]);
  // The in-plan recognition sprint records its study time like every other practice.
  const sprintSession = useStudySession("sprint");
  const [autoDone, setAutoDone] = useState<string[]>([]);
  const [sprintItems, setSprintItems] = useState<QueueRecognition[] | null>(null);
  const [building, startBuilding] = useTransition();
  const [sprintLoading, startSprint] = useTransition();

  // Restore today's plan after hydration (localStorage isn't available during SSR).
  useEffect(() => {
    const stored = readStored(`${storagePrefix}:${localDateKey()}`);
    if (stored) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time restore from storage
      setPlan(stored.plan);
      setManual(stored.manual);
    }
  }, [storagePrefix]);

  const save = useCallback(
    (nextPlan: BuiltPlan | null, nextManual: string[]) => {
      setPlan(nextPlan);
      setManual(nextManual);
      writeStored(`${storagePrefix}:${localDateKey()}`, nextPlan ? { plan: nextPlan, manual: nextManual } : null);
    },
    [storagePrefix],
  );

  // Pick up completions made on other pages (drills, problems) when the user comes back.
  useEffect(() => {
    if (!plan) return;
    let cancelled = false;
    const refresh = async () => {
      try {
        const ids = await getPlanProgressAction({ since: plan.createdAt, steps: plan.steps });
        if (!cancelled) setAutoDone(ids);
      } catch {
        // Best effort; manual check-offs still work.
      }
    };
    const onFocus = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    void refresh();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [plan]);

  const build = () => {
    startBuilding(async () => {
      try {
        const next = await buildSessionPlanAction({ minutes, language });
        setAutoDone([]);
        setSprintItems(null);
        save(next, []);
        if (next.steps.length === 0) toast("Nothing fits in that time. Try more minutes.");
      } catch {
        toast.error("Couldn't build a session. Please try again.");
      }
    });
  };

  const toggle = (id: string) => {
    if (!plan) return;
    save(plan, manual.includes(id) ? manual.filter((m) => m !== id) : [...manual, id]);
  };

  const updateStep = (index: number, step: PlanStep) => {
    if (!plan) return;
    const steps = plan.steps.map((s, i) => (i === index ? step : s));
    save({ ...plan, steps }, manual);
  };

  const startRecognitionSprint = (count: number) => {
    startSprint(async () => {
      try {
        setSprintItems(await getRecognitionSprintItemsAction(Math.min(20, Math.max(1, count))));
      } catch {
        toast.error("Couldn't load the sprint. Please try again.");
      }
    });
  };

  const done = new Set([...manual, ...autoDone]);
  const steps = plan?.steps ?? [];
  const doneSteps = steps.filter((s) => done.has(s.id));
  const doneSeconds = doneSteps.reduce((sum, s) => sum + s.estimateSeconds, 0);

  return (
    <Card id="session-builder">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ListChecksIcon className="size-4" aria-hidden />
          Build a session
        </CardTitle>
        <CardDescription>
          Due reviews first, then an accepted challenge, a new problem from your next pattern, and a recognition
          sprint if there&apos;s time left.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end">
          <div className="space-y-1.5">
            <Label htmlFor="session-minutes">Minutes available</Label>
            <div className="flex flex-wrap items-center gap-2">
              {PRESETS.map((p) => (
                <Button
                  key={p}
                  type="button"
                  size="sm"
                  variant={minutes === p ? "default" : "outline"}
                  aria-pressed={minutes === p}
                  onClick={() => setMinutes(p)}
                >
                  {p} min
                </Button>
              ))}
              <Input
                id="session-minutes"
                type="number"
                inputMode="numeric"
                min={1}
                max={240}
                value={minutes}
                onChange={(e) => setMinutes(Math.max(1, Math.min(240, Math.round(Number(e.target.value) || 1))))}
                className="h-8 w-20"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <span className="text-sm font-medium" id="session-language-label">
              Language
            </span>
            <div role="group" aria-labelledby="session-language-label" className="flex gap-2">
              {LANGUAGE_CHOICES.map((c) => (
                <Button
                  key={c.value}
                  type="button"
                  size="sm"
                  variant={language === c.value ? "default" : "outline"}
                  aria-pressed={language === c.value}
                  onClick={() => setLanguage(c.value)}
                >
                  {c.label}
                </Button>
              ))}
            </div>
          </div>
          <Button type="button" onClick={build} disabled={building} className="sm:ml-auto">
            {building ? <Loader2Icon className="animate-spin" aria-hidden /> : <TimerIcon aria-hidden />}
            {plan ? "Rebuild plan" : "Generate plan"}
          </Button>
        </div>

        {plan ? (
          <section aria-label="Session plan" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <p className="text-muted-foreground">
                <span className="font-medium text-foreground">
                  {doneSteps.length} of {steps.length} done
                </span>{" "}
                · {formatEstimate(doneSeconds)} of {formatEstimate(plan.totalSeconds)} planned (budget{" "}
                {formatEstimate(plan.budgetSeconds)})
                {plan.skippedReviews > 0 ? ` · ${plan.skippedReviews} due reviews didn't fit` : ""}
              </p>
              <Button type="button" variant="ghost" size="sm" onClick={() => save(null, [])}>
                <RotateCcwIcon aria-hidden />
                Clear
              </Button>
            </div>
            <ProgressBar value={doneSteps.length} max={Math.max(1, steps.length)} label="Session plan progress" />
            {steps.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing fits in that time. Try a longer session.</p>
            ) : (
              <ol className="divide-y rounded-lg border">
                {steps.map((step, index) => (
                  <PlanStepRow
                    key={step.id}
                    step={step}
                    done={done.has(step.id)}
                    auto={autoDone.includes(step.id)}
                    sessionLanguage={plan.language === "both" ? "both" : "single"}
                    onToggle={() => toggle(step.id)}
                    onLanguageChange={(lang) => updateStep(index, withLanguage(step, lang))}
                    onStartSprint={() => startRecognitionSprint(step.count ?? 10)}
                    sprintLoading={sprintLoading}
                  />
                ))}
              </ol>
            )}
            {sprintItems ? (
              <div className="rounded-lg border p-3 sm:p-4">
                <h3 className="mb-3 text-sm font-medium">Recognition sprint</h3>
                {sprintItems.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No recognition items available yet.</p>
                ) : (
                  <RecognitionReview
                    items={sprintItems}
                    patterns={patterns}
                    mode="sprint"
                    hotkeys={false}
                    onFirstInteraction={sprintSession.ensureStarted}
                    onFinished={() => {
                      sprintSession.end();
                      setSprintItems(null);
                      if (plan && !manual.includes("sprint")) save(plan, [...manual, "sprint"]);
                      toast.success("Sprint complete!");
                    }}
                  />
                )}
              </div>
            ) : null}
          </section>
        ) : null}
      </CardContent>
    </Card>
  );
}

function PlanStepRow({
  step,
  done,
  auto,
  sessionLanguage,
  onToggle,
  onLanguageChange,
  onStartSprint,
  sprintLoading,
}: {
  step: PlanStep;
  done: boolean;
  auto: boolean;
  sessionLanguage: "both" | "single";
  onToggle: () => void;
  onLanguageChange: (language: Language) => void;
  onStartSprint: () => void;
  sprintLoading: boolean;
}) {
  const anchor = INLINE_ANCHORS[step.id];
  return (
    <li className={cn("flex flex-col gap-2 p-3 sm:flex-row sm:items-center", done && "bg-muted/40")}>
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <button
          type="button"
          role="checkbox"
          aria-checked={done}
          aria-label={`Mark "${step.title}" as ${done ? "not done" : "done"}`}
          onClick={onToggle}
          disabled={auto}
          className="mt-0.5 shrink-0 rounded-full text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:cursor-default"
        >
          {done ? <CheckCircle2Icon className="size-5 text-success" /> : <CircleIcon className="size-5" />}
        </button>
        <div className="min-w-0 space-y-0.5">
          <p className={cn("font-medium break-words", done && "text-muted-foreground line-through")}>{step.title}</p>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <span>{step.detail}</span>
            <span aria-label="Estimate">~{formatEstimate(step.estimateSeconds)}</span>
            {step.language ? <LanguageBadge language={step.language} /> : null}
          </p>
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2 pl-8 sm:pl-0">
        {step.kind === "new_problem" && step.language && sessionLanguage === "both" && !done ? (
          <LanguageSwitcher variant="item" size="sm" value={step.language} onChange={onLanguageChange} />
        ) : null}
        {step.kind === "recognition_sprint" ? (
          <Button type="button" size="sm" variant="outline" onClick={onStartSprint} disabled={sprintLoading || done}>
            {sprintLoading ? <Loader2Icon className="animate-spin" aria-hidden /> : null}
            Start sprint
          </Button>
        ) : step.href ? (
          <Button asChild size="sm" variant="outline">
            <Link href={step.href}>Open</Link>
          </Button>
        ) : anchor ? (
          <Button asChild size="sm" variant="ghost">
            <a href={anchor}>Review below</a>
          </Button>
        ) : null}
      </div>
    </li>
  );
}
