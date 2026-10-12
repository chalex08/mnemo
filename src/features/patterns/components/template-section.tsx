"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { CheckIcon, CopyIcon, DumbbellIcon, ListPlusIcon, PencilIcon, RotateCcwIcon, SaveIcon } from "lucide-react";
import { toast } from "sonner";

import { CodeEditor, LanguageSwitcher } from "@/components/shared";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { stripComments } from "@/features/drills/normalize";
import { LANGUAGE_IDS, LANGUAGES, type Language } from "@/lib/language";
import { useLanguage } from "@/lib/use-language";
import { addTemplateToReviewAction, resetCustomTemplateAction, saveCustomTemplateAction } from "../actions";
import { MASTERY_LABELS } from "../mastery";
import type { LanguageMastery } from "../queries";
import { effectiveTemplates, type CustomTemplates } from "../user-templates-core";
import { MasteryPill } from "./mastery-pill";

export type TemplateSectionProps = {
  patternId: string;
  slug: string;
  /** The built-in templates. */
  referenceTemplates: Record<Language, string>;
  /** The user's own templates, by language; these replace the reference where present. */
  customTemplates: CustomTemplates;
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

/** "Your template" / "Reference" tag shown next to a template. */
function SourceBadge({ custom }: { custom: boolean }) {
  return custom ? (
    <Badge className="bg-primary/15 text-primary" data-testid="template-source">
      Your template
    </Badge>
  ) : (
    <Badge variant="outline" className="text-muted-foreground" data-testid="template-source">
      Reference
    </Badge>
  );
}

/**
 * Template viewer for a pattern page: language switch (defaults to the global language),
 * side-by-side view, copy, hide-comments, the selected language's pitfalls, and the
 * "Drill this template" / "Add to review queue" actions for the selected language.
 *
 * The user can replace the reference with their own template per language ("Use my own
 * template"); everything here and in drills then uses theirs. "Reset to reference" deletes it.
 */
export function TemplateSection({
  patternId,
  slug,
  referenceTemplates,
  customTemplates,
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
  const [custom, setCustom] = useState<CustomTemplates>(customTemplates);
  // Follow fresh server data (e.g. after a save revalidates the page).
  const [prevCustom, setPrevCustom] = useState(customTemplates);
  if (prevCustom !== customTemplates) {
    setPrevCustom(customTemplates);
    setCustom(customTemplates);
  }
  /** The language whose own template is being edited, with the draft. */
  const [editing, setEditing] = useState<{ language: Language; draft: string } | null>(null);
  /** Show the reference instead of the user's own template (single view only). */
  const [showReference, setShowReference] = useState(false);
  const [isSaving, startSaving] = useTransition();

  const templates = effectiveTemplates(referenceTemplates, custom);
  const isCustom = (l: Language) => custom[l] !== undefined;
  const viewed = (l: Language) => (showReference && isCustom(l) ? referenceTemplates[l] : templates[l]);
  const shown = (l: Language) => (hideComments ? stripComments(viewed(l), l) : viewed(l));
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

  const startEditing = () => {
    setShowReference(false);
    // Start from the user's own template, or from the reference as a starting point.
    setEditing({ language, draft: templates[language] });
  };

  const saveOwn = () => {
    if (!editing) return;
    const { language: lang, draft } = editing;
    startSaving(async () => {
      try {
        const res = await saveCustomTemplateAction({ patternId, language: lang, code: draft });
        if (!res.ok) {
          toast.error(res.error);
          return;
        }
        setCustom((c) => ({ ...c, [lang]: draft }));
        setEditing(null);
        toast.success(`Saved your ${LANGUAGES[lang].displayName} template. Drills now use it.`);
      } catch {
        toast.error("Couldn't save your template");
      }
    });
  };

  const resetToReference = () =>
    startSaving(async () => {
      try {
        await resetCustomTemplateAction({ patternId, language });
        setCustom((c) => {
          const next = { ...c };
          delete next[language];
          return next;
        });
        setShowReference(false);
        toast.success(`Back to the reference ${LANGUAGES[language].displayName} template`);
      } catch {
        toast.error("Couldn't reset your template");
      }
    });

  return (
    <>
      <Card>
        <CardHeader className="gap-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <CardTitle className="text-base">Template</CardTitle>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              {sideBySide || editing ? null : (
                <LanguageSwitcher variant="item" size="sm" value={language} onChange={setLanguage} />
              )}
              <div className="flex items-center gap-2">
                <Switch
                  id="side-by-side"
                  size="sm"
                  checked={sideBySide}
                  onCheckedChange={setSideBySide}
                  disabled={!!editing}
                />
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
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-sm font-medium">
                      {LANGUAGES[l].displayName}
                      <SourceBadge custom={isCustom(l)} />
                    </span>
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
          ) : editing ? (
            <div className="space-y-2" data-testid="custom-template-editor">
              <p className="text-sm text-muted-foreground">
                Write the {LANGUAGES[editing.language].displayName} template you want to practise. Drills will compare
                against it instead of the reference.
              </p>
              <CodeEditor
                language={editing.language}
                value={editing.draft}
                onChange={(draft) => setEditing((e) => (e ? { ...e, draft } : e))}
                height={Math.max(editorHeight(editing.draft), 320)}
                ariaLabel={`Your ${LANGUAGES[editing.language].displayName} template`}
              />
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="outline" onClick={() => setEditing(null)} disabled={isSaving}>
                  Cancel
                </Button>
                <Button onClick={saveOwn} disabled={isSaving || !editing.draft.trim()}>
                  <SaveIcon data-icon="inline-start" />
                  Save my template
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <SourceBadge custom={isCustom(language) && !showReference} />
                  {isCustom(language) ? (
                    <Button variant="link" size="sm" className="h-auto px-0" onClick={() => setShowReference((v) => !v)}>
                      {showReference ? "Show my template" : "Compare with the reference"}
                    </Button>
                  ) : null}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={startEditing} disabled={isSaving}>
                    <PencilIcon data-icon="inline-start" />
                    {isCustom(language) ? "Edit my template" : "Use my own template"}
                  </Button>
                  {isCustom(language) ? (
                    <ResetTemplateButton language={language} disabled={isSaving} onConfirm={resetToReference} />
                  ) : null}
                  <CopyButton code={shown(language)} language={language} />
                </div>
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

function ResetTemplateButton({
  language,
  disabled,
  onConfirm,
}: {
  language: Language;
  disabled: boolean;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button size="sm" variant="outline" disabled={disabled}>
          <RotateCcwIcon data-icon="inline-start" />
          Reset to reference
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete your {LANGUAGES[language].displayName} template?</AlertDialogTitle>
          <AlertDialogDescription>
            The pattern page and drills will use the reference template again. Your drill history and review schedule
            are kept. This can&apos;t be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={onConfirm}>
            Reset to reference
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
