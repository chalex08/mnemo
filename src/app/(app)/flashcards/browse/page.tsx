// OWNED BY: Flashcards session
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeftIcon, ChevronLeftIcon, ChevronRightIcon, PencilIcon, PlusIcon, SearchXIcon } from "lucide-react";

import { EmptyState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { BrowseToolbar } from "@/features/flashcards/components/browse-toolbar";
import { CardFormDialog } from "@/features/flashcards/components/card-form-dialog";
import { CardBack, CardFront, CardMeta } from "@/features/flashcards/components/card-content";
import { DeleteCardButton } from "@/features/flashcards/components/delete-card-button";
import { browseFlashcards, listPatternOptions } from "@/features/flashcards/queries";
import { browseHref, parseBrowseParams, type RawSearchParams } from "@/features/flashcards/schemas";
import { getCurrentUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Browse flashcards" };

export default async function FlashcardBrowsePage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const user = await getCurrentUser();
  const params = parseBrowseParams(await searchParams);
  const [result, patterns] = await Promise.all([browseFlashcards(user.id, params), listPatternOptions()]);
  const from = result.total === 0 ? 0 : (result.page - 1) * result.pageSize + 1;
  const to = Math.min(result.total, result.page * result.pageSize);

  return (
    <>
      <PageHeader
        title="Browse cards"
        description="Seeded decks plus your own private cards."
        actions={
          <>
            <Button asChild variant="outline" size="sm">
              <Link href="/flashcards">
                <ArrowLeftIcon aria-hidden />
                Decks
              </Link>
            </Button>
            <CardFormDialog
              patterns={patterns}
              trigger={
                <Button size="sm">
                  <PlusIcon aria-hidden />
                  New card
                </Button>
              }
            />
          </>
        }
      />

      <div className="space-y-4">
        <BrowseToolbar key={JSON.stringify(params)} params={params} />

        <p className="text-sm text-muted-foreground" aria-live="polite">
          {result.total === 0 ? "No cards" : `Showing ${from}–${to} of ${result.total}`}
        </p>

        {result.items.length === 0 ? (
          <EmptyState
            icon={SearchXIcon}
            title="No cards match"
            description="Try another search or filter, or add your own card."
          />
        ) : (
          <ul className="space-y-3" aria-label="Flashcards">
            {result.items.map((card) => (
              <li key={card.id} className="rounded-xl border bg-card p-4" data-testid="flashcard-row">
                <div className="flex items-start justify-between gap-2">
                  <CardMeta card={card} />
                  {card.mine ? (
                    <div className="-mt-1 -mr-1 flex shrink-0 gap-1">
                      <CardFormDialog
                        card={card}
                        patterns={patterns}
                        trigger={
                          <Button variant="ghost" size="icon-sm" aria-label={`Edit card: ${card.front.slice(0, 60)}`}>
                            <PencilIcon aria-hidden />
                          </Button>
                        }
                      />
                      <DeleteCardButton cardId={card.id} front={card.front} />
                    </div>
                  ) : null}
                </div>
                <CardFront card={card} className="mt-3 text-sm" />
                <details className="mt-2 group">
                  <summary className="cursor-pointer text-sm text-muted-foreground select-none hover:text-foreground">
                    Show answer
                  </summary>
                  <CardBack card={card} className="mt-2" />
                </details>
              </li>
            ))}
          </ul>
        )}

        {result.pageCount > 1 ? (
          <nav className="flex items-center justify-between gap-2" aria-label="Pagination">
            <Button asChild={result.page > 1} variant="outline" size="sm" disabled={result.page <= 1}>
              {result.page > 1 ? (
                <Link href={browseHref({ ...params, page: result.page - 1 })}>
                  <ChevronLeftIcon aria-hidden />
                  Previous
                </Link>
              ) : (
                <span>
                  <ChevronLeftIcon aria-hidden />
                  Previous
                </span>
              )}
            </Button>
            <span className="text-sm text-muted-foreground">
              Page {result.page} of {result.pageCount}
            </span>
            <Button asChild={result.page < result.pageCount} variant="outline" size="sm" disabled={result.page >= result.pageCount}>
              {result.page < result.pageCount ? (
                <Link href={browseHref({ ...params, page: result.page + 1 })}>
                  Next
                  <ChevronRightIcon aria-hidden />
                </Link>
              ) : (
                <span>
                  Next
                  <ChevronRightIcon aria-hidden />
                </span>
              )}
            </Button>
          </nav>
        ) : null}
      </div>
    </>
  );
}
