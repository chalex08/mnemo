import Link from "next/link";
import { CheckIcon, ChevronRightIcon, CodeXmlIcon, PuzzleIcon } from "lucide-react";

import { DifficultyBadge, LanguageBadge } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

import type { QueueProblem, QueueTemplate } from "../types";

export type ItemListProps =
  | { kind: "template"; items: QueueTemplate[] }
  | { kind: "problem"; items: QueueProblem[] };

type Row = {
  id: string;
  title: string;
  href: string;
  language: QueueTemplate["language"];
  done: boolean;
  overdue: boolean;
  difficulty?: QueueProblem["difficulty"];
};

function toRows(props: ItemListProps): Row[] {
  if (props.kind === "template") {
    return props.items.map((t) => ({
      id: t.reviewItemId,
      title: t.name,
      href: t.href,
      language: t.language,
      done: t.done,
      overdue: t.overdue,
    }));
  }
  return props.items.map((p) => ({
    id: p.reviewItemId,
    title: p.title,
    href: p.href,
    language: p.language,
    done: p.done,
    overdue: p.overdue,
    difficulty: p.difficulty,
  }));
}

/** Templates / problems due today. Not reviewed inline — each row links to the drill or problem page. */
export function ItemList(props: ItemListProps) {
  const rows = toRows(props);
  if (rows.length === 0) return null;
  const done = rows.filter((r) => r.done).length;
  const Icon = props.kind === "template" ? CodeXmlIcon : PuzzleIcon;

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2">
          <Icon className="size-4 text-muted-foreground" aria-hidden />
          {props.kind === "template" ? "Templates" : "Problems"}
        </CardTitle>
        <span className="text-xs text-muted-foreground tabular-nums">
          {done} of {rows.length} done
        </span>
      </CardHeader>
      <CardContent className="px-0">
        <ul className="divide-y">
          {rows.map((row) => (
            <li key={row.id}>
              {row.done ? (
                <div className="flex min-h-12 items-center gap-3 px-4 py-2 text-muted-foreground">
                  <CheckIcon className="size-4 shrink-0 text-success" aria-hidden />
                  <span className="min-w-0 flex-1 truncate line-through decoration-muted-foreground/40">
                    {row.title}
                  </span>
                  <RowBadges row={row} />
                  <span className="text-xs">Done</span>
                </div>
              ) : (
                <Link
                  href={row.href}
                  className="flex min-h-12 items-center gap-3 px-4 py-2 transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none"
                >
                  <span className="size-4 shrink-0 rounded-full border-2 border-muted-foreground/40" aria-hidden />
                  <span className="min-w-0 flex-1 truncate font-medium">{row.title}</span>
                  <RowBadges row={row} />
                  <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                </Link>
              )}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function RowBadges({ row }: { row: Row }) {
  return (
    <span className={cn("flex shrink-0 flex-wrap items-center justify-end gap-1", row.done && "opacity-70")}>
      {row.overdue ? (
        <Badge variant="outline" className="hidden border-warning/40 text-warning-foreground sm:inline-flex dark:text-warning">
          Overdue
        </Badge>
      ) : null}
      {row.difficulty ? <DifficultyBadge difficulty={row.difficulty} /> : null}
      <LanguageBadge language={row.language} />
    </span>
  );
}
