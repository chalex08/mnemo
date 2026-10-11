"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { PlusIcon } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { LANGUAGE_IDS, LANGUAGES, type Language } from "@/lib/language";
import { useLanguage } from "@/lib/use-language";
import type { MistakeCategory } from "@/types";
import { logMistakeAction } from "../actions";
import { MISTAKE_CATEGORIES, mistakeCategoryLabel } from "../categories";

const NONE = "none";
const NOTE_MAX = 2000;

export type LogMistakeDialogProps = {
  patterns: { id: string; name: string }[];
  /** Custom trigger (defaults to a "Log a mistake" button). */
  trigger?: React.ReactNode;
};

/** "Log a mistake" button + dialog form, posting to `logMistakeAction`. */
export function LogMistakeDialog({ patterns, trigger }: LogMistakeDialogProps) {
  const router = useRouter();
  const { language: globalLanguage } = useLanguage();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [category, setCategory] = useState<MistakeCategory | "">("");
  const [language, setLanguage] = useState<Language | typeof NONE>(globalLanguage);
  const [patternId, setPatternId] = useState<string>(NONE);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const ids = { category: useId(), language: useId(), pattern: useId(), note: useId(), error: useId() };

  function reset() {
    setCategory("");
    setLanguage(globalLanguage);
    setPatternId(NONE);
    setNote("");
    setError(null);
  }

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (!next) reset();
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!category) {
      setError("Pick a category.");
      return;
    }
    setError(null);
    startTransition(async () => {
      const result = await logMistakeAction({
        category,
        language: language === NONE ? null : language,
        patternId: patternId === NONE ? null : patternId,
        note,
      });
      if (!result.ok) {
        setError(result.error);
        toast.error(result.error);
        return;
      }
      toast.success("Mistake logged");
      setOpen(false);
      reset();
      router.refresh();
    });
  }

  const categoryLanguage = language === NONE ? null : language;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button>
            <PlusIcon data-icon="inline-start" aria-hidden />
            Log a mistake
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={onSubmit} className="grid gap-4" aria-describedby={error ? ids.error : undefined}>
          <DialogHeader>
            <DialogTitle>Log a mistake</DialogTitle>
            <DialogDescription>Name the failure mode so you can spot it next time.</DialogDescription>
          </DialogHeader>

          <div className="grid gap-2">
            <Label htmlFor={ids.category}>Category</Label>
            <Select value={category} onValueChange={(v) => setCategory(v as MistakeCategory)}>
              <SelectTrigger id={ids.category} className="w-full" aria-invalid={error === "Pick a category." || undefined}>
                <SelectValue placeholder="Choose a category" />
              </SelectTrigger>
              <SelectContent>
                {MISTAKE_CATEGORIES.map((c) => (
                  <SelectItem key={c} value={c}>
                    {mistakeCategoryLabel(c, categoryLanguage)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor={ids.language}>Language</Label>
              <Select value={language} onValueChange={(v) => setLanguage(v as Language | typeof NONE)}>
                <SelectTrigger id={ids.language} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LANGUAGE_IDS.map((l) => (
                    <SelectItem key={l} value={l}>
                      {LANGUAGES[l].displayName}
                    </SelectItem>
                  ))}
                  <SelectItem value={NONE}>Not language-specific</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor={ids.pattern}>Pattern (optional)</Label>
              <Select value={patternId} onValueChange={setPatternId}>
                <SelectTrigger id={ids.pattern} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>No pattern</SelectItem>
                  {patterns.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor={ids.note}>Note</Label>
            <Textarea
              id={ids.note}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={NOTE_MAX}
              rows={4}
              placeholder="What went wrong, and what should you do differently?"
            />
          </div>

          {error ? (
            <p id={ids.error} role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}

          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save mistake"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
