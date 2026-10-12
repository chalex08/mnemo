import { Badge } from "@/components/ui/badge";
import { LANGUAGES, type Language } from "@/lib/language";
import { cn } from "@/lib/utils";
import { MASTERY_LABELS, type MasteryLevel } from "../mastery";

const TONE: Record<MasteryLevel, string> = {
  none: "border-dashed text-muted-foreground",
  learning: "border-warning/40 bg-warning/10 text-warning-foreground dark:text-warning",
  reviewing: "border-primary/30 bg-primary/10 text-primary",
  mastered: "border-success/30 bg-success/10 text-success",
};

const DOTS: Record<MasteryLevel, number> = { none: 0, learning: 1, reviewing: 2, mastered: 3 };

/** "C++ ●●○ Reviewing" — the user's template mastery in one language. Server-safe. */
export function MasteryPill({
  language,
  level,
  compact = false,
  className,
}: {
  language: Language;
  level: MasteryLevel;
  /** Hide the text label (dots + language only); the label stays available to screen readers. */
  compact?: boolean;
  className?: string;
}) {
  const label = `${LANGUAGES[language].displayName} template: ${MASTERY_LABELS[level]}`;
  return (
    <Badge variant="outline" className={cn("gap-1.5", TONE[level], className)} title={label} aria-label={label}>
      <span className="font-medium">{LANGUAGES[language].displayName}</span>
      <span className="flex gap-0.5" aria-hidden>
        {[1, 2, 3].map((i) => (
          <span
            key={i}
            className={cn("size-1.5 rounded-full", i <= DOTS[level] ? "bg-current" : "bg-current opacity-25")}
          />
        ))}
      </span>
      {compact ? null : <span aria-hidden>{MASTERY_LABELS[level]}</span>}
    </Badge>
  );
}
