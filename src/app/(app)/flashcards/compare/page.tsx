// OWNED BY: Flashcards session
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeftIcon, ColumnsIcon } from "lucide-react";

import { EmptyState, LanguageBadge, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { CardBack, CardFront } from "@/features/flashcards/components/card-content";
import { getSyntaxComparison } from "@/features/flashcards/compare";
import { conceptLabel } from "@/features/flashcards/pairing";
import type { FlashcardView } from "@/features/flashcards/types";
import { getCurrentUser } from "@/lib/auth";
import { LANGUAGES, type Language } from "@/lib/language";
import { getUserSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "C++ vs Python" };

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
  // The user's global language goes on the left.
  const order: [Language, Language] = settings.preferredLanguage === "python" ? ["python", "cpp"] : ["cpp", "python"];
  const unpaired = [
    { language: "cpp" as const, items: comparison.onlyCpp },
    { language: "python" as const, items: comparison.onlyPython },
  ].filter((g) => g.items.length > 0);

  return (
    <>
      <PageHeader
        title="C++ vs Python"
        description="The same idea in both languages, side by side."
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
          description="Pairs appear when a concept has both a C++ and a Python syntax card."
        />
      ) : (
        <ul className="space-y-6" aria-label="Paired syntax cards">
          {comparison.pairs.map((pair) => (
            <li key={pair.concept} className="space-y-2" data-testid="syntax-pair">
              <h2 className="text-sm font-semibold">{conceptLabel(pair.concept)}</h2>
              <div className="grid gap-3 md:grid-cols-2">
                {order.map((lang) => (
                  <SyntaxCell key={lang} card={pair[lang]} language={lang} />
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}

      {unpaired.length > 0 ? (
        <section className="mt-10 space-y-4" aria-labelledby="unpaired-heading">
          <h2 id="unpaired-heading" className="text-lg font-semibold">
            Not paired yet
          </h2>
          <div className="grid gap-6 md:grid-cols-2">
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
