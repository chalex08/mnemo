"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { CalendarClockIcon, DumbbellIcon, LanguagesIcon, PlayIcon, ShapesIcon } from "lucide-react";

import { EmptyState, LanguageBadge, LanguageSwitcher } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LANGUAGE_IDS, LANGUAGES, type Language } from "@/lib/language";
import { useLanguage } from "@/lib/use-language";
import type { DrillPattern, DueTemplate } from "../queries";
import { DrillSession, type DrillSpec } from "./drill-session";

/** The natural template to translate from: Python 2 <-> Python 3, C++ <-> Python 3. */
const DEFAULT_SOURCE: Record<Language, Language> = { cpp: "python", python: "cpp", python2: "python" };

type Active = { queue: DrillSpec[]; index: number; key: number };

export function DrillWorkbench({
  patterns,
  due,
  initialPatternSlug,
  initialLanguage,
  fromToday,
}: {
  patterns: DrillPattern[];
  due: DueTemplate[];
  initialPatternSlug?: string;
  initialLanguage?: Language;
  fromToday?: boolean;
}) {
  const { language: globalLanguage } = useLanguage();
  const byId = useMemo(() => new Map(patterns.map((p) => [p.id, p])), [patterns]);
  const initialPattern = patterns.find((p) => p.slug === initialPatternSlug);

  const [patternId, setPatternId] = useState(initialPattern?.id ?? patterns[0]?.id ?? "");
  const [language, setLanguage] = useState<Language>(initialLanguage ?? globalLanguage);
  const [translate, setTranslate] = useState(false);
  const [sourceChoice, setSourceChoice] = useState<Language | null>(null);
  const [dueBoth, setDueBoth] = useState(false);
  const [active, setActive] = useState<Active | null>(() => {
    // ?pattern=<slug>&language=… jumps straight into the drill.
    const lang = initialLanguage ?? globalLanguage;
    return initialPattern && initialPattern.templates[lang].trim()
      ? { queue: [{ pattern: initialPattern, language: lang }], index: 0, key: 0 }
      : null;
  });
  // Follow the global toggle when it changes, unless a drill is in progress.
  const [prevGlobal, setPrevGlobal] = useState(globalLanguage);
  if (prevGlobal !== globalLanguage) {
    setPrevGlobal(globalLanguage);
    if (!active) setLanguage(globalLanguage);
  }

  const categories = useMemo(() => {
    const map = new Map<string, DrillPattern[]>();
    for (const p of patterns) map.set(p.category, [...(map.get(p.category) ?? []), p]);
    return [...map.entries()];
  }, [patterns]);

  const dueQueue: DrillSpec[] = useMemo(
    () =>
      due.flatMap((d) => {
        const pattern = byId.get(d.patternId);
        if (!pattern || !pattern.templates[d.language].trim()) return [];
        if (!dueBoth && d.language !== globalLanguage) return [];
        return [{ pattern, language: d.language }];
      }),
    [due, byId, dueBoth, globalLanguage],
  );

  if (patterns.length === 0) {
    return <EmptyState icon={ShapesIcon} title="No templates to drill yet" description="Run npm run db:seed to load patterns." />;
  }

  const start = (queue: DrillSpec[]) => setActive((a) => ({ queue, index: 0, key: (a?.key ?? 0) + 1 }));

  if (active) {
    const spec = active.queue[active.index];
    const hasNext = active.index < active.queue.length - 1;
    return (
      <DrillSession
        key={`${active.key}-${active.index}`}
        spec={spec}
        queuePosition={active.queue.length > 1 ? `${active.index + 1} of ${active.queue.length}` : undefined}
        onNext={hasNext ? () => setActive({ ...active, index: active.index + 1 }) : undefined}
        nextLabel="Next due template"
        onExit={() => setActive(null)}
        fromToday={fromToday}
      />
    );
  }

  const selected = byId.get(patternId);
  // The chosen source unless it's the language being written; then the default for that language.
  const source = sourceChoice && sourceChoice !== language ? sourceChoice : DEFAULT_SOURCE[language];
  const canStart =
    !!selected && !!selected.templates[language].trim() && (!translate || !!selected.templates[source].trim());

  return (
    <Tabs defaultValue="pick" className="gap-4">
      <TabsList className="w-full sm:w-fit">
        <TabsTrigger value="pick">
          <DumbbellIcon />
          Pick a pattern
        </TabsTrigger>
        <TabsTrigger value="due">
          <CalendarClockIcon />
          What&apos;s due
          <span className="rounded-full bg-muted px-1.5 text-xs tabular-nums" data-testid="due-count">
            {dueQueue.length}
          </span>
        </TabsTrigger>
      </TabsList>

      <TabsContent value="pick">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">New drill</CardTitle>
            <CardDescription>
              Write the template from a blank editor, then compare it with the reference and rate your recall.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
              <div className="space-y-2">
                <Label htmlFor="drill-pattern">Pattern</Label>
                <Select value={patternId} onValueChange={setPatternId}>
                  <SelectTrigger id="drill-pattern" className="w-full">
                    <SelectValue placeholder="Choose a pattern" />
                  </SelectTrigger>
                  <SelectContent>
                    {categories.map(([category, items]) => (
                      <SelectGroup key={category}>
                        <SelectLabel>{category}</SelectLabel>
                        {items.map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.name}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <span className="text-sm font-medium">Write in</span>
                <LanguageSwitcher variant="item" value={language} onChange={setLanguage} />
              </div>
            </div>

            <div className="flex items-start gap-3 rounded-lg border p-3">
              <Switch id="translate-mode" checked={translate} onCheckedChange={setTranslate} />
              <div className="space-y-0.5">
                <Label htmlFor="translate-mode" className="flex items-center gap-1.5">
                  <LanguagesIcon className="size-4" aria-hidden />
                  Translate drill
                </Label>
                <p className="text-sm text-muted-foreground">
                  See the {LANGUAGES[source].displayName} template and write it in {LANGUAGES[language].displayName}.
                  Counts as a {LANGUAGES[language].displayName} drill.
                </p>
                {translate ? (
                  <div className="flex flex-wrap items-center gap-2 pt-1.5">
                    <span className="text-sm">From</span>
                    <LanguageSwitcher
                      variant="item"
                      size="sm"
                      label="Translate from"
                      languages={LANGUAGE_IDS.filter((l) => l !== language)}
                      value={source}
                      onChange={setSourceChoice}
                    />
                  </div>
                ) : null}
              </div>
            </div>

            {selected && !canStart ? (
              <p className="text-sm text-destructive">This pattern has no template in that language yet.</p>
            ) : null}
            {selected && canStart && selected.custom[language] ? (
              <p className="text-sm text-muted-foreground" data-testid="drill-own-template">
                You&apos;ll be compared against your own {LANGUAGES[language].displayName} template.{" "}
                <Link href={`/patterns/${selected.slug}`} className="underline underline-offset-2">
                  Edit it
                </Link>
              </p>
            ) : null}

            <Button
              size="lg"
              className="w-full sm:w-auto"
              disabled={!canStart}
              onClick={() =>
                selected && start([{ pattern: selected, language, sourceLanguage: translate ? source : undefined }])
              }
            >
              <PlayIcon data-icon="inline-start" />
              Start drill
            </Button>
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="due">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Drill what&apos;s due</CardTitle>
            <CardDescription>
              Template reviews that are due now, oldest first
              {dueBoth ? " (all languages)" : ` (${LANGUAGES[globalLanguage].displayName})`}.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-2">
              <Switch id="due-both" checked={dueBoth} onCheckedChange={setDueBoth} />
              <Label htmlFor="due-both" className="font-normal">
                Include all languages
              </Label>
            </div>
            {dueQueue.length === 0 ? (
              <EmptyState
                icon={CalendarClockIcon}
                title="Nothing due"
                description="Add templates to your review queue from a pattern page, or pick a pattern to drill."
                className="py-6"
              />
            ) : (
              <>
                <ul className="divide-y rounded-lg border text-sm" data-testid="due-list">
                  {dueQueue.slice(0, 8).map((d) => (
                    <li key={`${d.pattern.id}-${d.language}`} className="flex items-center justify-between gap-2 px-3 py-2">
                      <span className="truncate">{d.pattern.name}</span>
                      <LanguageBadge language={d.language} />
                    </li>
                  ))}
                  {dueQueue.length > 8 ? (
                    <li className="px-3 py-2 text-muted-foreground">+{dueQueue.length - 8} more</li>
                  ) : null}
                </ul>
                <Button size="lg" className="w-full sm:w-auto" onClick={() => start(dueQueue)}>
                  <PlayIcon data-icon="inline-start" />
                  Start {dueQueue.length} {dueQueue.length === 1 ? "drill" : "drills"}
                </Button>
              </>
            )}
          </CardContent>
        </Card>
      </TabsContent>
    </Tabs>
  );
}
