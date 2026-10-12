// OWNED BY: Flashcards session
import type { Metadata } from "next";
import Link from "next/link";
import { ColumnsIcon, LayersIcon, LibraryIcon } from "lucide-react";

import { EmptyState, LanguageBadge, PageHeader } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { countNewIntroducedToday, getDeckOverview, remainingNewToday } from "@/features/flashcards/queries";
import { studyHref, type StudyParams } from "@/features/flashcards/schemas";
import type { DeckCounts } from "@/features/flashcards/types";
import { getCurrentUser } from "@/lib/auth";
import { LANGUAGES, type Language } from "@/lib/language";
import { getUserSettings } from "@/lib/settings";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Flashcards" };

type DeckTile = {
  id: string;
  title: string;
  description: string;
  language?: Language;
  highlighted?: boolean;
  counts: DeckCounts;
  study: Partial<StudyParams>;
};

export default async function FlashcardsPage() {
  const user = await getCurrentUser();
  const settings = await getUserSettings(user.id);
  const [overview, introducedToday] = await Promise.all([
    getDeckOverview(user.id),
    countNewIntroducedToday(user.id, new Date(), settings.timeZone),
  ]);
  const newLeft = remainingNewToday(settings.newFlashcardsPerDay, introducedToday);
  const preferred = settings.preferredLanguage;
  const other: Language = preferred === "cpp" ? "python" : "cpp";
  const syntaxCounts = { cpp: overview.syntaxCpp, python: overview.syntaxPython };

  const syntaxTile = (language: Language, highlighted: boolean): DeckTile => ({
    id: `syntax-${language}`,
    title: `${LANGUAGES[language].displayName} syntax`,
    description: `Idioms and standard-library calls in ${LANGUAGES[language].displayName}.`,
    language,
    highlighted,
    counts: syntaxCounts[language],
    study: { deck: "syntax", language },
  });

  const decks: DeckTile[] = [
    syntaxTile(preferred, true),
    {
      id: "trigger",
      title: "Trigger",
      description: "Spot the pattern from the signals in a problem.",
      counts: overview.trigger,
      study: { deck: "trigger" },
    },
    syntaxTile(other, false),
    {
      id: "complexity",
      title: "Complexity",
      description: "Time and space costs of common operations.",
      counts: overview.complexity,
      study: { deck: "complexity" },
    },
  ];

  const allDue = overview.all.due;

  return (
    <>
      <PageHeader
        title="Flashcards"
        description={`${newLeft} of ${settings.newFlashcardsPerDay} new cards left today.`}
        actions={
          <>
            <Button asChild variant="outline" size="sm">
              <Link href="/flashcards/browse">
                <LibraryIcon aria-hidden />
                Browse cards
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/flashcards/compare">
                <ColumnsIcon aria-hidden />
                C++ vs Python
              </Link>
            </Button>
            <Button asChild size="sm" variant={allDue > 0 ? "default" : "secondary"}>
              <Link href={studyHref({ deck: "all", language: "both", includeNew: false })}>
                Study all due ({allDue})
              </Link>
            </Button>
          </>
        }
      />

      {overview.all.total === 0 ? (
        <EmptyState
          icon={LayersIcon}
          title="No flashcards yet"
          description="Seeded decks will appear here. You can also add your own cards."
          action={
            <Button asChild>
              <Link href="/flashcards/browse">Add a card</Link>
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {decks.map((deck) => {
            const newAvailable = Math.min(deck.counts.unseen, newLeft);
            const ready = deck.counts.due + newAvailable;
            return (
              <Card
                key={deck.id}
                data-testid={`deck-${deck.id}`}
                className={cn(deck.highlighted && "ring-2 ring-primary/40")}
              >
                <CardHeader>
                  <CardTitle>
                    <h2 className="flex flex-wrap items-center gap-2 text-base font-semibold">
                      {deck.title}
                      {deck.language ? <LanguageBadge language={deck.language} /> : null}
                      {deck.highlighted ? <Badge className="bg-primary/15 text-primary">Your language</Badge> : null}
                    </h2>
                  </CardTitle>
                  <CardDescription>{deck.description}</CardDescription>
                </CardHeader>
                <CardContent>
                  <dl className="grid grid-cols-3 gap-2 text-center text-sm">
                    <Stat label="Total" value={deck.counts.total} />
                    <Stat label="Due" value={deck.counts.due} tone={deck.counts.due > 0 ? "text-primary" : undefined} />
                    <Stat label="New today" value={newAvailable} />
                  </dl>
                </CardContent>
                <CardFooter className="mt-auto">
                  {deck.counts.total === 0 ? (
                    <Button variant="outline" className="w-full" disabled>
                      No cards yet
                    </Button>
                  ) : (
                    <Button asChild className="w-full" variant={ready > 0 ? "default" : "outline"}>
                      <Link href={studyHref(deck.study)} aria-label={`Study ${deck.title}`}>
                        {ready > 0 ? `Study (${ready})` : "Study"}
                      </Link>
                    </Button>
                  )}
                </CardFooter>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: string }) {
  return (
    <div className="rounded-lg bg-muted px-2 py-2">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn("text-lg font-semibold tabular-nums", tone)}>{value}</dd>
    </div>
  );
}
