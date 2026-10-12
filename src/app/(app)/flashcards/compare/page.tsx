// OWNED BY: Flashcards session
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeftIcon, ColumnsIcon } from "lucide-react";

import { EmptyState, LanguageBadge, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { CardBack, CardFront } from "@/features/flashcards/components/card-content";
import { getSyntaxComparison } from "@/features/flashcards/compare";
import { conceptLabel, pairLanguages } from "@/features/flashcards/pairing";
import type { FlashcardView } from "@/features/flashcards/types";
import { getCurrentUser } from "@/lib/auth";
import { LANGUAGE_IDS, LANGUAGES, type Language } from "@/lib/language";
import { getUserSettings } from "@/lib/settings";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Compare languages" };

function SyntaxCell({ card, language }: { card: FlashcardView; language: Language }) {
  return (
    <div className="min-w-0 space-y-2 rounded-lg border bg-card p-3">
      <LanguageBadge language={language} />
      <CardFront card={card} className="text-sm" />
      <CardBack card={card} />
    </div>
  );
}

export default async function FlashcardComparePage() {
  const user = await getCurrentUser();
  const [settings, comparison] = await Promise.all([getUserSettings(user.id), getSyntaxComparison(user.id)]);
  // The user's global language goes on the left, then the rest in the usual order.
  const preferred = settings.preferredLanguage;
  const order = [preferred, ...LANGUAGE_IDS.filter((l) => l !== preferred)];
  const unpaired = order
    .map((language) => ({ language, items: comparison.unpaired[language] }))
    .filter((g) => g.items.length > 0);

  return (
    <>
      <PageHeader
        title="Compare languages"
        description="The same idea in C++, Python 3 and Python 2, side by side."
        actions={
          <Button asChild variant="outline" size="sm">
            <Link href="/flashcards">
              <ArrowLeftIcon aria-hidden />
              Decks
            </Link>
          </Button>
        }
      />

      {comparison.pairs.length === 0 ? (
        <EmptyState
          icon={ColumnsIcon}
          title="No paired syntax cards yet"
          description="Pairs appear when a concept has syntax cards in at least two languages."
        />
      ) : (
        <ul className="space-y-6" aria-label="Paired syntax cards">
          {comparison.pairs.map((pair) => {
            const present = pairLanguages(pair);
            const langs = order.filter((l) => present.includes(l));
            return (
              <li key={pair.concept} className="space-y-2" data-testid="syntax-pair">
                <h2 className="text-sm font-semibold">{conceptLabel(pair.concept)}</h2>
                <div className={cn("grid gap-3", langs.length > 2 ? "md:grid-cols-2 xl:grid-cols-3" : "md:grid-cols-2")}>
                  {langs.map((lang) => (
                    <SyntaxCell key={lang} card={pair.cards[lang]!} language={lang} />
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {unpaired.length > 0 ? (
        <section className="mt-10 space-y-4" aria-labelledby="unpaired-heading">
          <h2 id="unpaired-heading" className="text-lg font-semibold">
            Not paired yet
          </h2>
          <div className={cn("grid gap-6", unpaired.length > 2 ? "md:grid-cols-2 xl:grid-cols-3" : "md:grid-cols-2")}>
            {unpaired.map((group) => (
              <div key={group.language} className="space-y-3">
                <h3 className="text-sm font-medium text-muted-foreground">
                  Only in {LANGUAGES[group.language].displayName}
                </h3>
                <ul className="space-y-3">
                  {group.items.map(({ concept, card }) => (
                    <li key={concept}>
                      <SyntaxCell card={card} language={group.language} />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}
