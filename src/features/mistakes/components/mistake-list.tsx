import Link from "next/link";
import { problemHref } from "@/lib/links";
import { ChevronLeftIcon, ChevronRightIcon, SearchXIcon } from "lucide-react";

import { EmptyState, LanguageBadge, PatternBadge } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { mistakeCategoryLabel } from "../categories";
import { mistakesHref, type MistakeFilters } from "../filters";
import { formatMistakeDate } from "../format";
import type { MistakeListPage } from "../queries";
import { DeleteMistakeButton } from "./delete-mistake-button";

/** The filtered, paginated list of the user's mistakes with prev/next links. Server component. */
export function MistakeList({
  page,
  filters,
  now = new Date(),
}: {
  page: MistakeListPage;
  filters: MistakeFilters;
  now?: Date;
}) {
  if (page.items.length === 0) {
    return (
      <EmptyState
        icon={SearchXIcon}
        title={page.page > 1 ? "No more mistakes" : "No mistakes match these filters"}
        description="Try a different category, pattern or language."
        action={
          <Button variant="outline" asChild>
            <Link href="/mistakes">Clear filters</Link>
          </Button>
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <ul className="divide-y rounded-xl border bg-card" aria-label="Mistakes">
        {page.items.map((m) => {
          const label = mistakeCategoryLabel(m.category, m.language);
          return (
            <li key={m.id} className="flex gap-3 p-3 sm:p-4" data-testid="mistake-row">
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-medium">{label}</span>
                  {m.language ? <LanguageBadge language={m.language} /> : null}
                  {m.pattern ? <PatternBadge name={m.pattern.name} slug={m.pattern.slug} /> : null}
                  <time
                    dateTime={m.createdAt.toISOString()}
                    title={m.createdAt.toISOString().slice(0, 16).replace("T", " ") + " UTC"}
                    className="ml-auto text-xs text-muted-foreground"
                  >
                    {formatMistakeDate(m.createdAt, now)}
                  </time>
                </div>
                {m.note ? (
                  <p className="text-sm whitespace-pre-wrap text-muted-foreground break-words">{m.note}</p>
                ) : null}
                {m.problem ? (
                  <p className="text-xs text-muted-foreground">
                    From an attempt on{" "}
                    <Link href={problemHref(m.problem.slug, { language: m.language })} className="font-medium text-foreground hover:underline">
                      {m.problem.title}
                    </Link>
                  </p>
                ) : null}
              </div>
              <div className="shrink-0">
                <DeleteMistakeButton id={m.id} label={label} />
              </div>
            </li>
          );
        })}
      </ul>

      {page.hasPrev || page.hasNext ? (
        <nav className="flex items-center justify-between gap-2" aria-label="Pagination">
          {page.hasPrev ? (
            <Button variant="outline" size="sm" asChild>
              <Link href={mistakesHref({ ...filters, page: page.page - 1 })} rel="prev">
                <ChevronLeftIcon data-icon="inline-start" aria-hidden />
                Newer
              </Link>
            </Button>
          ) : (
            <span />
          )}
          <span className="text-xs text-muted-foreground">Page {page.page}</span>
          {page.hasNext ? (
            <Button variant="outline" size="sm" asChild>
              <Link href={mistakesHref({ ...filters, page: page.page + 1 })} rel="next">
                Older
                <ChevronRightIcon data-icon="inline-end" aria-hidden />
              </Link>
            </Button>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </div>
  );
}
