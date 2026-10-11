import { LanguageBadge } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { DECK_LABELS } from "../schemas";
import type { FlashcardView } from "../types";

/** Deck / language / pattern / ownership badges for a card. Server-safe. */
export function CardMeta({ card, isNew, className }: { card: FlashcardView; isNew?: boolean; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)}>
      <Badge variant="secondary">{DECK_LABELS[card.deck]}</Badge>
      {card.language ? <LanguageBadge language={card.language} /> : null}
      {card.patternName ? <Badge variant="outline">{card.patternName}</Badge> : null}
      {card.mine ? <Badge variant="outline">Mine</Badge> : null}
      {isNew ? <Badge className="bg-primary/15 text-primary">New</Badge> : null}
    </div>
  );
}

/** Front text. Server-safe. */
export function CardFront({ card, className }: { card: FlashcardView; className?: string }) {
  return <p className={cn("text-base font-medium whitespace-pre-wrap text-pretty break-words", className)}>{card.front}</p>;
}

/** Back text — monospace code block for syntax cards. Server-safe. */
export function CardBack({ card, className }: { card: FlashcardView; className?: string }) {
  if (card.deck === "syntax") {
    return (
      <pre
        className={cn(
          "overflow-x-auto rounded-lg bg-muted px-3 py-2.5 font-mono text-sm leading-relaxed whitespace-pre-wrap break-words",
          className,
        )}
      >
        <code>{card.back}</code>
      </pre>
    );
  }
  return <p className={cn("text-sm whitespace-pre-wrap text-pretty break-words", className)}>{card.back}</p>;
}
