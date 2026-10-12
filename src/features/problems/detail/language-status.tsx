import { CheckCircle2Icon, ClockIcon } from "lucide-react";

import { LanguageBadge } from "@/components/shared";
import { LANGUAGE_IDS, type Language } from "@/lib/language";
import type { LanguageStatus } from "../detail-queries";

/** Per-language summary: attempts, solved, review due. Server-safe. */
export function LanguageStatusSummary({
  statuses,
  now,
}: {
  statuses: Record<Language, LanguageStatus>;
  now: Date;
}) {
  return (
    <ul className="grid gap-2 sm:grid-cols-3" aria-label="Status by language">
      {LANGUAGE_IDS.map((lang) => {
        const s = statuses[lang];
        return (
          <li
            key={lang}
            className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border bg-card px-3 py-2 text-sm"
            data-testid={`status-${lang}`}
          >
            <LanguageBadge language={lang} />
            <span className="text-muted-foreground">
              {s.attemptCount === 1 ? "1 attempt" : `${s.attemptCount} attempts`}
            </span>
            {s.solved ? (
              <span className="inline-flex items-center gap-1 text-success-foreground dark:text-success">
                <CheckCircle2Icon className="size-3.5" aria-hidden />
                Solved
              </span>
            ) : null}
            <span className="inline-flex items-center gap-1 text-muted-foreground">
              <ClockIcon className="size-3.5" aria-hidden />
              {dueLabel(s, now)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function dueLabel(s: LanguageStatus, now: Date): string {
  if (!s.scheduled || !s.dueAt) return "Not scheduled";
  if (s.due) return "Due now";
  const days = Math.ceil((s.dueAt.getTime() - now.getTime()) / 86_400_000);
  return days <= 1 ? "Due within a day" : `Due in ${days} days`;
}
