import { TrophyIcon } from "lucide-react";

import { PatternBadge, UserLink } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

import { formatResponseMs, type SprintPatternResult } from "../core";
import type { FriendSprintBest, SprintStats } from "../stats";

/** Small labelled number tile. Server-safe. */
export function StatTile({ label, value, hint }: { label: string; value: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <div className="rounded-lg border bg-card p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-xl font-semibold tabular-nums">{value}</div>
      {hint ? <div className="text-xs text-muted-foreground">{hint}</div> : null}
    </div>
  );
}

const pctText = (fraction: number | null) => (fraction === null ? "—" : `${Math.round(fraction * 100)}%`);

/** Headline numbers from {@link SprintStats}. Server-safe. */
export function SprintStatsSummary({ stats }: { stats: SprintStats }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      <StatTile label="Sprints" value={stats.sprintsCompleted} />
      <StatTile
        label="Best"
        value={stats.bestScore ? `${stats.bestScore.pct}%` : "—"}
        hint={stats.bestScore ? `${stats.bestScore.correct}/${stats.bestScore.total}` : undefined}
      />
      <StatTile
        label="Last"
        value={stats.lastScore ? `${stats.lastScore.pct}%` : "—"}
        hint={stats.lastScore ? `${stats.lastScore.correct}/${stats.lastScore.total}` : undefined}
      />
      <StatTile label="Accuracy" value={pctText(stats.accuracy)} hint={`${stats.totalAttempts} answers`} />
      <StatTile label="Avg response" value={formatResponseMs(stats.avgResponseMs)} />
    </div>
  );
}

/** Per-pattern accuracy bars (weakest first). Works for history stats and a single sprint. Server-safe. */
export function PatternAccuracyList({
  rows,
  className,
}: {
  rows: Array<Pick<SprintPatternResult, "patternId" | "name" | "slug" | "attempts" | "correct">>;
  className?: string;
}) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">No answers yet.</p>;
  return (
    <ul className={cn("space-y-2.5", className)}>
      {rows.map((r) => {
        const pct = r.attempts > 0 ? Math.round((r.correct / r.attempts) * 100) : 0;
        return (
          <li key={r.patternId} className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <PatternBadge name={r.name} slug={r.slug} className="max-w-[70%] truncate" />
              <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
                {r.correct}/{r.attempts} · {pct}%
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
              <div
                className={cn(
                  "h-full rounded-full",
                  pct >= 80 ? "bg-success" : pct >= 50 ? "bg-warning" : "bg-destructive/70",
                )}
                style={{ width: `${Math.max(4, pct)}%` }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Best sprint score of me and my friends. Server-safe. */
export function FriendsBestList({ rows }: { rows: FriendSprintBest[] }) {
  if (rows.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No finished sprints yet among you and your friends. Be the first!
      </p>
    );
  }
  return (
    <ol className="space-y-2" aria-label="Best sprint scores">
      {rows.map((r, i) => (
        <li
          key={r.userId}
          className={cn("flex items-center gap-2 rounded-lg px-2 py-1.5", r.isMe && "bg-accent/60")}
        >
          <span className="w-5 shrink-0 text-center font-mono text-xs text-muted-foreground">
            {i === 0 ? <TrophyIcon className="mx-auto size-3.5 text-warning" aria-label="Top" /> : i + 1}
          </span>
          <UserLink
            username={r.username}
            displayName={r.displayName}
            avatarUrl={r.avatarUrl}
            size="xs"
            className="min-w-0 flex-1"
          />
          {r.isMe ? (
            <Badge variant="secondary" className="shrink-0">
              You
            </Badge>
          ) : null}
          <span className="shrink-0 font-mono text-sm tabular-nums">
            {r.correct}/{r.total}
            <span className="ml-1 text-xs text-muted-foreground">{r.pct}%</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Recent sprint scores, newest first. Server-safe. */
export function RecentSprintsList({ recent }: { recent: SprintStats["recent"] }) {
  if (recent.length === 0) return <p className="text-sm text-muted-foreground">No sprints yet.</p>;
  return (
    <ul className="divide-y">
      {recent.map((r) => (
        <li key={r.createdAt.toISOString()} className="flex items-center justify-between gap-2 py-2 text-sm">
          <time dateTime={r.createdAt.toISOString()} className="text-muted-foreground">
            {r.createdAt.toLocaleDateString("en", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
          </time>
          <span className="font-mono tabular-nums">
            {r.correct}/{r.total} <span className="text-xs text-muted-foreground">{r.pct}%</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
