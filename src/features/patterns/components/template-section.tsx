"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { CheckIcon, CopyIcon, DumbbellIcon, ListPlusIcon } from "lucide-react";
import { toast } from "sonner";

import { CodeEditor, LanguageSwitcher } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { stripComments } from "@/features/drills/normalize";
import { LANGUAGE_IDS, LANGUAGES, type Language } from "@/lib/language";
import { useLanguage } from "@/lib/use-language";
import { addTemplateToReviewAction } from "../actions";
import { MASTERY_LABELS } from "../mastery";
import type { LanguageMastery } from "../queries";
import { MasteryPill } from "./mastery-pill";

export type TemplateSectionProps = {
  patternId: string;
  slug: string;
  templates: Record<Language, string>;
  pitfallsCommon: string[];
  pitfallsByLanguage: Record<Language, string[]>;
  mastery: LanguageMastery;
};

function editorHeight(code: string) {
  const lines = code.split("\n").length;
  return Math.min(Math.max(lines * 21 + 32, 140), 560);
}

function CopyButton({ code, language }: { code: string; language: Language }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      size="sm"
      variant="outline"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(code);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          toast.error("Couldn't copy to the clipboard");
        }
      }}
      aria-label={`Copy ${LANGUAGES[language].displayName} template`}
    >
      {copied ? <CheckIcon data-icon="inline-start" /> : <CopyIcon data-icon="inline-start" />}
      {copied ? "Copied" : "Copy"}
    </Button>
  );
}

/**
 * Template viewer for a pattern page: C++/Python switch (defaults to the global language),
 * side-by-side view, copy, hide-comments, the selected language's pitfalls, and the
 * "Drill this template" / "Add to review queue" actions for the selected language.
 */
export function TemplateSection({
  patternId,
  slug,
  templates,
  pitfallsCommon,
  pitfallsByLanguage,
  mastery: initialMastery,
}: TemplateSectionProps) {
  const { language: globalLanguage } = useLanguage();
  const [language, setLanguage] = useState<Language>(globalLanguage);
  // Follow the global toggle when it changes while the page is open (the per-item switch still overrides).
  const [prevGlobal, setPrevGlobal] = useState(globalLanguage);
  if (prevGlobal !== globalLanguage) {
    setPrevGlobal(globalLanguage);
    setLanguage(globalLanguage);
  }
  const [sideBySide, setSideBySide] = useState(false);
  const [hideComments, setHideComments] = useState(false);
  const [mastery, setMastery] = useState(initialMastery);
  const [isPending, startTransition] = useTransition();

  const shown = (l: Language) => (hideComments ? stripComments(templates[l], l) : templates[l]);
  const pitfalls = pitfallsByLanguage[language];

  const addToReview = () =>
    startTransition(async () => {
      try {
        const res = await addTemplateToReviewAction({ patternId, language });
        setMastery((m) => ({ ...m, [language]: res.mastery }));
        toast.success(
          res.alreadyQueued
            ? `Already in your review queue (${MASTERY_LABELS[res.mastery].toLowerCase()})`
            : `${LANGUAGES[language].displayName} template added to your review queue`,
        );
      } catch {
        toast.error("Couldn't add to the review queue");
      }
    });

  return (
    <>
      <Card>
        <CardHeader className="gap-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <CardTitle className="text-base">Template</CardTitle>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              {sideBySide ? null : <LanguageSwitcher variant="item" size="sm" value={language} onChange={setLanguage} />}
              <div className="flex items-center gap-2">
                <Switch id="side-by-side" size="sm" checked={sideBySide} onCheckedChange={setSideBySide} />
                <Label htmlFor="side-by-side" className="text-sm font-normal">
                  Side by side
                </Label>
              </div>
              <div className="flex items-center gap-2">
                <Switch id="hide-comments" size="sm" checked={hideComments} onCheckedChange={setHideComments} />
                <Label htmlFor="hide-comments" className="text-sm font-normal">
                  Hide comments
                </Label>
              </div>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {sideBySide ? (
            <div className="grid gap-4 lg:grid-cols-2">
              {LANGUAGE_IDS.map((l) => (
                <div key={l} className="min-w-0 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium">{LANGUAGES[l].displayName}</span>
                    <CopyButton code={shown(l)} language={l} />
                  </div>
                  <CodeEditor
                    language={l}
                    value={shown(l) || "// No template yet"}
                    readOnly
                    height={editorHeight(shown(l))}
                    ariaLabel={`${LANGUAGES[l].displayName} template`}
                  />
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex justify-end">
                <CopyButton code={shown(language)} language={language} />
              </div>
              <CodeEditor
                language={language}
                value={shown(language) || "// No template yet"}
                readOnly
                height={editorHeight(shown(language))}
                ariaLabel={`${LANGUAGES[language].displayName} template`}
              />
            </div>
          )}

          <div className="flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap gap-1.5">
              {LANGUAGE_IDS.map((l) => (
                <MasteryPill key={l} language={l} level={mastery[l]} />
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2 sm:flex">
              <Button asChild>
                <Link href={`/drills?pattern=${encodeURIComponent(slug)}&language=${language}`}>
                  <DumbbellIcon data-icon="inline-start" />
                  Drill this template
                </Link>
              </Button>
              <Button variant="outline" onClick={addToReview} disabled={isPending || !templates[language]}>
                <ListPlusIcon data-icon="inline-start" />
                Add to review queue
              </Button>
            </div>
          </div>
          {sideBySide ? (
            <p className="text-xs text-muted-foreground">
              Actions use {LANGUAGES[language].displayName}.{" "}
              <button type="button" className="underline underline-offset-2" onClick={() => setSideBySide(false)}>
                Switch language
              </button>
            </p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Common pitfalls</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          {pitfallsCommon.length ? (
            <ul className="list-disc space-y-1.5 pl-5">
              {pitfallsCommon.map((p, i) => (
                <li key={i}>{p}</li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground">No general pitfalls listed.</p>
          )}
          <div className="space-y-2">
            <h3 className="font-medium" data-testid="language-pitfalls-heading">
              {LANGUAGES[language].displayName} pitfalls
            </h3>
            {pitfalls.length ? (
              <ul className="list-disc space-y-1.5 pl-5">
                {pitfalls.map((p, i) => (
                  <li key={i}>{p}</li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground">None listed for {LANGUAGES[language].displayName}.</p>
            )}
          </div>
        </CardContent>
      </Card>
    </>
  );
}
