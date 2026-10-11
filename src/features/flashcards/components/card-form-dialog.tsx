"use client";

import { useState, useTransition } from "react";
import { Loader2Icon } from "lucide-react";
import { toast } from "sonner";

import { LanguageSwitcher } from "@/components/shared";
import { Button } from "@/components/ui/button";
import {
  Dialog,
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
import { useLanguage } from "@/lib/use-language";
import type { FlashcardDeck, Language } from "@/types";
import { createFlashcardAction, updateFlashcardAction } from "../actions";
import { BACK_MAX, DECK_LABELS, FLASHCARD_DECKS, FRONT_MAX } from "../schemas";
import type { FlashcardView } from "../types";

const NO_PATTERN = "__none";

type PatternOption = { id: string; name: string };

/** Create (no `card`) or edit (with `card`) a custom card. */
export function CardFormDialog({
  card,
  patterns,
  trigger,
}: {
  card?: FlashcardView;
  patterns: PatternOption[];
  trigger: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        {open ? <CardForm card={card} patterns={patterns} onDone={() => setOpen(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function CardForm({ card, patterns, onDone }: { card?: FlashcardView; patterns: PatternOption[]; onDone: () => void }) {
  const { language: globalLanguage } = useLanguage();
  const [deck, setDeck] = useState<FlashcardDeck>(card?.deck ?? "syntax");
  const [language, setLanguage] = useState<Language>(card?.language ?? globalLanguage);
  const [front, setFront] = useState(card?.front ?? "");
  const [back, setBack] = useState(card?.back ?? "");
  const [patternId, setPatternId] = useState(card?.patternId ?? NO_PATTERN);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      deck,
      language: deck === "syntax" ? language : null,
      front,
      back,
      patternId: patternId === NO_PATTERN ? null : patternId,
    };
    startTransition(async () => {
      try {
        const res = card ? await updateFlashcardAction({ id: card.id, ...payload }) : await createFlashcardAction(payload);
        if (!res.ok) {
          setErrors(res.fieldErrors ?? {});
          toast.error(res.error);
          return;
        }
        toast.success(card ? "Card updated" : "Card created");
        onDone();
      } catch {
        toast.error("Something went wrong. Please try again.");
      }
    });
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>{card ? "Edit card" : "New custom card"}</DialogTitle>
        <DialogDescription>Custom cards are private to you.</DialogDescription>
      </DialogHeader>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="card-deck">Deck</Label>
          <Select value={deck} onValueChange={(v) => setDeck(v as FlashcardDeck)}>
            <SelectTrigger id="card-deck" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {FLASHCARD_DECKS.map((d) => (
                <SelectItem key={d} value={d}>
                  {DECK_LABELS[d]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {deck === "syntax" ? (
          <div className="space-y-1.5">
            <span className="text-sm font-medium" id="card-language-label">
              Language
            </span>
            <div aria-labelledby="card-language-label">
              <LanguageSwitcher variant="item" value={language} onChange={setLanguage} />
            </div>
            {errors.language ? <p className="text-sm text-destructive">{errors.language}</p> : null}
          </div>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="card-front">Front</Label>
        <Textarea
          id="card-front"
          value={front}
          onChange={(e) => setFront(e.target.value)}
          maxLength={FRONT_MAX}
          rows={3}
          required
          aria-invalid={!!errors.front || undefined}
        />
        {errors.front ? <p className="text-sm text-destructive">{errors.front}</p> : null}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="card-back">Back</Label>
        <Textarea
          id="card-back"
          value={back}
          onChange={(e) => setBack(e.target.value)}
          maxLength={BACK_MAX}
          rows={5}
          required
          className={deck === "syntax" ? "font-mono" : undefined}
          aria-invalid={!!errors.back || undefined}
        />
        {errors.back ? <p className="text-sm text-destructive">{errors.back}</p> : null}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="card-pattern">Pattern (optional)</Label>
        <Select value={patternId} onValueChange={setPatternId}>
          <SelectTrigger id="card-pattern" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_PATTERN}>None</SelectItem>
            {patterns.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {errors.patternId ? <p className="text-sm text-destructive">{errors.patternId}</p> : null}
      </div>

      <DialogFooter>
        <Button type="submit" disabled={pending}>
          {pending ? <Loader2Icon className="animate-spin" aria-hidden /> : null}
          {card ? "Save" : "Create card"}
        </Button>
      </DialogFooter>
    </form>
  );
}
