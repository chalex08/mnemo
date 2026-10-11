import { LanguageBadge } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { LANGUAGES, type Language } from "@/lib/language";
import { cn } from "@/lib/utils";
import { STATUS_LABELS, type ProblemStatus, type ProblemStatusInfo } from "../status";

const STATUS_STYLES: Record<ProblemStatus, { badge: string; dot: string }> = {
  unattempted: { badge: "text-muted-foreground", dot: "bg-muted-foreground/40" },
  due: {
    badge: "border-warning/40 bg-warning/10 text-warning-foreground dark:text-warning",
    dot: "bg-warning",
  },
  struggling: { badge: "border-destructive/30 bg-destructive/10 text-destructive", dot: "bg-destructive" },
  mastered: { badge: "border-success/30 bg-success/10 text-success", dot: "bg-success" },
  learning: { badge: "border-primary/25 bg-primary/10 text-primary", dot: "bg-primary" },
};

/** Pill showing the primary status of a problem in one language. Server-safe. */
export function ProblemStatusBadge({ info, className }: { info: ProblemStatusInfo; className?: string }) {
  // A due item that is also struggling gets a hint, since the filter matches both.
  const extra = info.status === "due" && info.struggling ? " · struggling" : "";
  return (
    <Badge
      variant="outline"
      data-testid="problem-status"
      data-status={info.status}
      className={cn(STATUS_STYLES[info.status].badge, className)}
    >
      {STATUS_LABELS[info.status]}
      {extra}
    </Badge>
  );
}

/** Compact "C++ ● Learning" indicator for the language that isn't selected. Server-safe. */
export function OtherLanguageStatus({
  language,
  info,
  className,
}: {
  language: Language;
  info: ProblemStatusInfo;
  className?: string;
}) {
  const label = `${LANGUAGES[language].displayName}: ${STATUS_LABELS[info.status]}`;
  return (
    <span
      className={cn("inline-flex items-center gap-1.5 text-xs text-muted-foreground", className)}
      title={label}
      data-testid="problem-status-other"
    >
      <LanguageBadge language={language} className="h-4 px-1.5 text-[0.65rem]" />
      <span className={cn("size-1.5 shrink-0 rounded-full", STATUS_STYLES[info.status].dot)} aria-hidden />
      <span>{STATUS_LABELS[info.status]}</span>
    </span>
  );
}
