import Link from "next/link";
import { ChevronLeftIcon, ChevronRightIcon, HistoryIcon } from "lucide-react";

import { EmptyState, formatDuration, LanguageBadge } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

import { elapsedMockSeconds, mockScore } from "./core";
import type { FinishedMock } from "./queries";

const dateFormat = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

function summarize(m: FinishedMock) {
  const { solved, total } = mockScore(m.problemIds, m.results);
  const seconds = m.endedAt ? elapsedMockSeconds(m.startedAt, m.endedAt, m.timeLimitMinutes) : 0;
  return { solved, total, seconds, date: dateFormat.format(m.startedAt) };
}

/** Scores over time as CSS bars (one per mock, oldest → newest). Server-safe. */
export function MockScoreChart({ mocks }: { mocks: FinishedMock[] }) {
  if (mocks.length < 2) return null;
  const points = mocks.map((m) => ({ id: m.id, ...summarize(m) }));
  const avg = Math.round((points.reduce((s, p) => s + (p.total ? p.solved / p.total : 0), 0) / points.length) * 100);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Scores over time</CardTitle>
        <CardDescription>
          Last {points.length} mocks · average {avg}% solved
        </CardDescription>
      </CardHeader>
      <CardContent>
        <figure aria-label="Mock scores over time" className="relative">
          {/* Recessive grid: 0%, 50%, 100% */}
          <div className="pointer-events-none absolute inset-x-8 inset-y-0 flex flex-col justify-between" aria-hidden>
            {[0, 1, 2].map((i) => (
              <div key={i} className="border-t border-dashed border-border/70" />
            ))}
          </div>
          <div className="absolute inset-y-0 left-0 flex w-7 flex-col justify-between text-[10px] text-muted-foreground tabular-nums" aria-hidden>
            <span className="-translate-y-1/2">100%</span>
            <span className="-translate-y-1/2">50%</span>
            <span className="-translate-y-1/2">0%</span>
          </div>
          <ol className="ml-8 flex h-32 items-end gap-0.5">
            {points.map((p) => {
              const pct = p.total ? (p.solved / p.total) * 100 : 0;
              const label = `${p.date}: ${p.solved}/${p.total} solved`;
              return (
                <li key={p.id} className="group relative flex h-full max-w-8 flex-1 items-end justify-center">
                  <Link
                    href={`/mock/${p.id}`}
                    aria-label={label}
                    title={label}
                    className="flex h-full w-full items-end justify-center rounded-sm px-px outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring/50"
                  >
                    <span
                      className={cn(
                        "w-full max-w-5 rounded-t-[4px] transition-opacity group-hover:opacity-80",
                        pct > 0 ? "bg-primary" : "bg-muted-foreground/30",
                      )}
                      style={{ height: pct > 0 ? `${pct}%` : "2px" }}
                    />
                  </Link>
                </li>
              );
            })}
          </ol>
          <figcaption className="mt-2 ml-8 flex justify-between text-[10px] text-muted-foreground">
            <span>{points[0].date}</span>
            <span>{points[points.length - 1].date}</span>
          </figcaption>
        </figure>
      </CardContent>
    </Card>
  );
}

/** Paginated list of finished mocks. Server-safe. */
export function MockHistoryList({ items, page, hasMore }: { items: FinishedMock[]; page: number; hasMore: boolean }) {
  if (items.length === 0 && page === 1) {
    return <EmptyState icon={HistoryIcon} title="No mocks yet" description="Finished mocks and their scores show up here." />;
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>History</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <ul className="divide-y rounded-lg border" data-testid="mock-history">
          {items.map((m) => {
            const s = summarize(m);
            return (
              <li key={m.id}>
                <Link
                  href={`/mock/${m.id}`}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 text-sm hover:bg-muted/50"
                >
                  <time dateTime={m.startedAt.toISOString()} className="min-w-24 font-medium">
                    {s.date}
                  </time>
                  <LanguageBadge language={m.language} />
                  <span className="tabular-nums">
                    <span className="font-medium">
                      {s.solved}/{s.total}
                    </span>{" "}
                    <span className="text-muted-foreground">solved</span>
                  </span>
                  <span className="ml-auto text-muted-foreground tabular-nums">{formatDuration(s.seconds)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
        {page > 1 || hasMore ? (
          <nav aria-label="History pages" className="flex items-center justify-between gap-2">
            {page > 1 ? (
              <Button variant="outline" size="sm" asChild>
                <Link href={page === 2 ? "/mock" : `/mock?page=${page - 1}`}>
                  <ChevronLeftIcon /> Newer
                </Link>
              </Button>
            ) : (
              <span />
            )}
            <span className="text-xs text-muted-foreground">Page {page}</span>
            {hasMore ? (
              <Button variant="outline" size="sm" asChild>
                <Link href={`/mock?page=${page + 1}`}>
                  Older <ChevronRightIcon />
                </Link>
              </Button>
            ) : (
              <span />
            )}
          </nav>
        ) : null}
      </CardContent>
    </Card>
  );
}
