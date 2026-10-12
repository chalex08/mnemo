import { Badge } from "@/components/ui/badge";
import { LANGUAGES, type Language } from "@/lib/language";
import { cn } from "@/lib/utils";

const LANGUAGE_DOT: Record<Language, string> = {
  cpp: "bg-sky-500",
  python: "bg-amber-400",
  python2: "bg-violet-400",
};

export type LanguageBadgeProps = {
  language: Language;
  className?: string;
};

/** Neutral pill with a coloured dot and the language name ("C++" / "Python 3" / "Python 2"). Server-safe. */
export function LanguageBadge({ language, className }: LanguageBadgeProps) {
  return (
    <Badge variant="outline" className={cn("text-muted-foreground", className)}>
      <span className={cn("size-1.5 rounded-full", LANGUAGE_DOT[language])} aria-hidden />
      {LANGUAGES[language].displayName}
    </Badge>
  );
}
