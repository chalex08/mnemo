import Link from "next/link";
import { ListChecksIcon } from "lucide-react";

import { DifficultyBadge, EmptyState } from "@/components/shared";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LANGUAGE_IDS, LANGUAGES } from "@/lib/language";
import type { LinkedProblem } from "../queries";
import { OutcomeBadge } from "./outcome-badge";

/** Problems that use the pattern, with the user's latest outcome per language. Server-safe. */
export function LinkedProblems({ problems }: { problems: LinkedProblem[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Linked problems ({problems.length})</CardTitle>
      </CardHeader>
      <CardContent>
        {problems.length === 0 ? (
          <EmptyState icon={ListChecksIcon} title="No linked problems yet" className="py-6" />
        ) : (
          <ul className="divide-y">
            <li className="hidden grid-cols-[1fr_7rem_7rem_7rem] gap-3 pb-2 text-xs font-medium text-muted-foreground sm:grid">
              <span>Problem</span>
              {LANGUAGE_IDS.map((l) => (
                <span key={l}>Latest in {LANGUAGES[l].displayName}</span>
              ))}
            </li>
            {problems.map((p) => (
              <li
                key={p.id}
                className="flex flex-col gap-2 py-3 sm:grid sm:grid-cols-[1fr_7rem_7rem_7rem] sm:items-center sm:gap-3"
                data-testid="linked-problem"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <Link href={`/problems/${p.slug}`} className="truncate font-medium hover:text-primary hover:underline">
                    {p.title}
                  </Link>
                  <DifficultyBadge difficulty={p.difficulty} className="shrink-0" />
                </div>
                {LANGUAGE_IDS.map((l) => {
                  const latest = p.latest[l];
                  return (
                    <div key={l} className="flex items-center gap-2 text-sm">
                      <span className="w-14 text-xs text-muted-foreground sm:hidden">{LANGUAGES[l].displayName}</span>
                      {latest ? (
                        <OutcomeBadge outcome={latest.outcome} />
                      ) : (
                        <span className="text-muted-foreground" aria-label="Not attempted">
                          —
                        </span>
                      )}
                    </div>
                  );
                })}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
