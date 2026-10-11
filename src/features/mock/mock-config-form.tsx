"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { InfoIcon, Loader2Icon, PlayIcon, TriangleAlertIcon } from "lucide-react";
import { toast } from "sonner";

import { LanguageSwitcher } from "@/components/shared";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { LANGUAGES, type Language } from "@/lib/language";
import { useLanguage } from "@/lib/use-language";
import { cn } from "@/lib/utils";

import { startMockAction } from "./actions";
import {
  DEFAULT_PROBLEM_COUNT,
  DEFAULT_TIME_LIMIT_MINUTES,
  DIFFICULTY_MIX_IDS,
  DIFFICULTY_MIX_LABELS,
  PROBLEM_COUNT_OPTIONS,
  TIME_LIMIT_OPTIONS,
  type DifficultyMix,
  type MockSource,
} from "./core";

export type MockConfigFormProps = {
  /** Problem counts for the shortfall note (from getProblemCounts). */
  counts: { total: number; unattempted: Record<Language, number> };
};

function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
  format = String,
}: {
  label: string;
  value: T;
  options: readonly T[];
  onChange: (v: T) => void;
  format?: (v: T) => string;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex flex-wrap gap-1 rounded-lg border bg-muted/60 p-0.5">
      {options.map((o) => (
        <button
          key={String(o)}
          type="button"
          aria-pressed={o === value}
          onClick={() => onChange(o)}
          className={cn(
            "h-7 rounded-md px-2.5 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
            o === value
              ? "bg-background text-foreground shadow-sm dark:bg-accent"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {format(o)}
        </button>
      ))}
    </div>
  );
}

/** Configure and start a mock assessment. Patterns are never shown here. */
export function MockConfigForm({ counts }: MockConfigFormProps) {
  const router = useRouter();
  const { language: globalLanguage } = useLanguage();
  const [language, setLanguage] = useState<Language>(globalLanguage);
  const [problemCount, setProblemCount] = useState<number>(DEFAULT_PROBLEM_COUNT);
  const [mix, setMix] = useState<DifficultyMix>("any");
  const [timeLimitMinutes, setTimeLimitMinutes] = useState<number>(DEFAULT_TIME_LIMIT_MINUTES);
  const [source, setSource] = useState<MockSource>("unattempted");
  const [pending, startTransition] = useTransition();

  const available = source === "mix" ? counts.total : counts.unattempted[language];
  const langName = LANGUAGES[language].displayName;

  function start() {
    startTransition(async () => {
      const res = await startMockAction({ language, problemCount, mix, timeLimitMinutes, source });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      if (res.selected < res.requested) {
        toast.info(`Only ${res.selected} matching problem${res.selected === 1 ? "" : "s"} available — your mock has ${res.selected}.`);
      } else if (res.substitutions > 0) {
        toast.info("Not enough problems at that difficulty — a nearby difficulty was used.");
      }
      router.push(`/mock/${res.id}`);
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>New mock</CardTitle>
        <CardDescription>Timed, interview-style. Problem patterns stay hidden until the debrief.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-2">
          <Label id="mock-language-label">Language</Label>
          <div>
            <LanguageSwitcher variant="item" value={language} onChange={setLanguage} />
          </div>
        </div>
        <div className="space-y-2">
          <Label>Problems</Label>
          <div>
            <Segmented
              label="Number of problems"
              value={problemCount}
              options={PROBLEM_COUNT_OPTIONS}
              onChange={setProblemCount}
            />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="mock-mix">Difficulty</Label>
          <Select value={mix} onValueChange={(v) => setMix(v as DifficultyMix)}>
            <SelectTrigger id="mock-mix" className="w-full sm:w-56">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {DIFFICULTY_MIX_IDS.map((id) => (
                <SelectItem key={id} value={id}>
                  {DIFFICULTY_MIX_LABELS[id]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="mock-time">Total time</Label>
          <Select value={String(timeLimitMinutes)} onValueChange={(v) => setTimeLimitMinutes(Number(v))}>
            <SelectTrigger id="mock-time" className="w-full sm:w-56">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TIME_LIMIT_OPTIONS.map((m) => (
                <SelectItem key={m} value={String(m)}>
                  {m} minutes
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="mock-source">Source</Label>
          <Select value={source} onValueChange={(v) => setSource(v as MockSource)}>
            <SelectTrigger id="mock-source" className="w-full sm:w-72">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="unattempted">Unattempted in {langName} only</SelectItem>
              <SelectItem value="mix">Mix (any problem)</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="sm:col-span-2">
          {available === 0 ? (
            <Alert variant="destructive">
              <TriangleAlertIcon />
              <AlertDescription>
                {source === "unattempted"
                  ? `You've attempted every problem in ${langName}. Switch the source to Mix to practise again.`
                  : "There are no problems yet."}
              </AlertDescription>
            </Alert>
          ) : available < problemCount ? (
            <Alert>
              <InfoIcon />
              <AlertDescription>
                Only {available} matching problem{available === 1 ? "" : "s"} available — your mock will have {available}.
              </AlertDescription>
            </Alert>
          ) : (
            <p className="text-xs text-muted-foreground">
              If a difficulty runs out, the nearest difficulty is used instead.
            </p>
          )}
        </div>
      </CardContent>
      <CardFooter>
        <Button onClick={start} disabled={pending || available === 0} className="w-full sm:w-auto">
          {pending ? <Loader2Icon className="animate-spin" /> : <PlayIcon />}
          Start mock
        </Button>
      </CardFooter>
    </Card>
  );
}
