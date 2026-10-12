import Link from "next/link";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LANGUAGE_IDS, type Language } from "@/lib/language";
import { cn } from "@/lib/utils";
import { mistakeCategoryLabel } from "../categories";
import { LANGUAGE_SERIES } from "../chart-data";
import { mistakesHref } from "../filters";
import type { CategoryStat } from "../stats-core";

type LangKey = Language | "unspecified";

function displayLabel(mode: CategoryStat): string {
  // A syntax bucket that is all one language reads better as "Python 3 syntax".
  if (mode.category === "language_syntax" && mode.unspecified === 0) {
    const used = LANGUAGE_IDS.filter((l) => mode[l] > 0);
    if (used.length === 1) return mistakeCategoryLabel(mode.category, used[0]);
  }
  return mode.label;
}

/** The top 3 failure modes of the last 30 days as prominent cards with a language split. Server component. */
export function TopFailureModes({ modes }: { modes: CategoryStat[] }) {
  if (modes.length === 0) {
    return (
      <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
        No mistakes in the last 30 days — nice. Older mistakes are still in the charts below.
      </p>
    );
  }
  return (
    <ol className="grid gap-3 sm:grid-cols-3" aria-label="Top failure modes, last 30 days">
      {modes.map((mode, i) => (
        <li key={mode.category}>
          <Card className="h-full gap-3 py-4">
            <CardHeader className="px-4">
              <p className="text-xs text-muted-foreground">#{i + 1} failure mode</p>
              <CardTitle className="text-base">
                <Link href={mistakesHref({ category: mode.category })} className="hover:underline">
                  {displayLabel(mode)}
                </Link>
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-2 px-4">
              <p>
                <span className="text-3xl font-semibold">{mode.total}</span>{" "}
                <span className="text-sm text-muted-foreground">{mode.total === 1 ? "time" : "times"} in 30 days</span>
              </p>
              <div className="flex h-2 gap-[2px]" aria-hidden>
                {LANGUAGE_SERIES.filter((s) => mode[s.key as LangKey] > 0).map((s, j, arr) => (
                  <span
                    key={s.key}
                    className={cn(s.color, j === 0 && "rounded-l-[4px]", j === arr.length - 1 && "rounded-r-[4px]")}
                    style={{ flexGrow: mode[s.key as LangKey], flexBasis: 0 }}
                  />
                ))}
              </div>
              <ul className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                {LANGUAGE_SERIES.map((s) => {
                  const n = mode[s.key as LangKey];
                  if (!n) return null;
                  return (
                    <li key={s.key} className="flex items-center gap-1.5">
                      <span className={cn("size-2 rounded-[2px]", s.color)} aria-hidden />
                      {s.label} <span className="font-medium text-foreground tabular-nums">{n}</span>
                    </li>
                  );
                })}
              </ul>
            </CardContent>
          </Card>
        </li>
      ))}
    </ol>
  );
}
