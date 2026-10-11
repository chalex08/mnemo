import Link from "next/link";
import { HistoryIcon } from "lucide-react";

import { EmptyState, formatDuration, LanguageBadge } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LANGUAGE_IDS, LANGUAGES, type Language } from "@/lib/language";
import type { DrillHistoryRow } from "../queries";
import { DrillRatingBadge } from "./outcome-badge";

const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

/**
 * The user's drills for this pattern, filterable by language via `?hl=cpp|python` and paged
 * via `?hp=N` (plain links, so it works without JS). Server-safe.
 */
export function DrillHistory({
  slug,
  rows,
  hasMore,
  page,
  language,
}: {
  slug: string;
  rows: DrillHistoryRow[];
  hasMore: boolean;
  page: number;
  language?: Language;
}) {
  const href = (opts: { hl?: Language; hp?: number }) => {
    const params = new URLSearchParams();
    if (opts.hl) params.set("hl", opts.hl);
    if (opts.hp && opts.hp > 1) params.set("hp", String(opts.hp));
    const qs = params.toString();
    return `/patterns/${slug}${qs ? `?${qs}` : ""}#drill-history`;
  };
  const filters: { label: string; value?: Language }[] = [
    { label: "All" },
    ...LANGUAGE_IDS.map((l) => ({ label: LANGUAGES[l].displayName, value: l })),
  ];

  return (
    <Card id="drill-history" className="scroll-mt-20">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle className="text-base">Your drill history</CardTitle>
        <nav aria-label="Filter drill history by language" className="flex gap-1">
          {filters.map((f) => (
            <Button key={f.label} asChild size="xs" variant={language === f.value ? "secondary" : "ghost"}>
              <Link href={href({ hl: f.value })} scroll={false} aria-current={language === f.value ? "true" : undefined}>
                {f.label}
              </Link>
            </Button>
          ))}
        </nav>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <EmptyState
            icon={HistoryIcon}
            title={page > 1 ? "No more drills" : "No drills yet"}
            description={page > 1 ? undefined : "Drill this template to start tracking your recall."}
            className="py-6"
          />
        ) : (
          <ul className="divide-y text-sm" data-testid="drill-history">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2.5" data-testid="drill-history-row">
                <time dateTime={r.createdAt.toISOString()} className="min-w-0 flex-1 text-muted-foreground">
                  {dateFormat.format(r.createdAt)} UTC
                </time>
                <LanguageBadge language={r.language} />
                <DrillRatingBadge rating={r.rating} />
                <span className="w-14 text-right font-mono tabular-nums" title="Time taken">
                  {formatDuration(r.durationSeconds)}
                </span>
              </li>
            ))}
          </ul>
        )}
        {page > 1 || hasMore ? (
          <div className="mt-3 flex justify-between">
            {page > 1 ? (
              <Button asChild size="sm" variant="ghost">
                <Link href={href({ hl: language, hp: page - 1 })} scroll={false}>
                  Newer
                </Link>
              </Button>
            ) : (
              <span />
            )}
            {hasMore ? (
              <Button asChild size="sm" variant="ghost">
                <Link href={href({ hl: language, hp: page + 1 })} scroll={false}>
                  Older
                </Link>
              </Button>
            ) : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
