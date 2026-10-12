// OWNED BY: Flashcards session
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeftIcon, PartyPopperIcon } from "lucide-react";

import { EmptyState, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { StudyLanguageSwitch } from "@/features/flashcards/components/study-language-switch";
import { StudySession } from "@/features/flashcards/components/study-session";
import { getStudyQueue } from "@/features/flashcards/queries";
import { DECK_LABELS, parseStudyParams, studyHref, type RawSearchParams } from "@/features/flashcards/schemas";
import { getCurrentUser } from "@/lib/auth";
import { LANGUAGES, type Language } from "@/lib/language";
import { getUserSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Study flashcards" };

export default async function FlashcardStudyPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const user = await getCurrentUser();
  const params = parseStudyParams(await searchParams);
  const settings = await getUserSettings(user.id);

  const languageMatters = params.deck === "syntax" || params.deck === "all";
  // Default to the global language; "both" (or a language-neutral deck) means no language filter.
  const language: Language | null =
    !languageMatters || params.language === "both" ? null : (params.language ?? settings.preferredLanguage);

  const queue = await getStudyQueue(user.id, {
    deck: params.deck,
    language,
    mine: params.mine,
    includeNew: params.includeNew,
    newPerDay: settings.newFlashcardsPerDay,
    timeZone: settings.timeZone,
  });

  const deckName =
    params.deck === "all"
      ? params.includeNew
        ? "All decks"
        : "All due cards"
      : params.deck === "syntax" && language
        ? `${LANGUAGES[language].displayName} syntax`
        : DECK_LABELS[params.deck];
  const scope = [
    params.deck === "all" ? (language ? `${LANGUAGES[language].displayName} + language-neutral` : "Both languages") : null,
    params.mine ? "my cards only" : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const selfHref = studyHref({ ...params, language: params.language ?? language ?? undefined });

  return (
    <>
      <PageHeader
        title={deckName}
        description={
          [scope, `${queue.dueCount} due, ${queue.newCount} new`].filter(Boolean).join(" · ")
        }
        actions={
          <>
            {languageMatters ? (
              <>
                <StudyLanguageSwitch params={params} value={language ?? settings.preferredLanguage} />
                {params.deck === "all" && language ? (
                  <Button asChild variant="ghost" size="sm">
                    <Link href={studyHref({ ...params, language: "both" })}>Both languages</Link>
                  </Button>
                ) : null}
              </>
            ) : null}
            <Button asChild variant="outline" size="sm">
              <Link href="/flashcards">
                <ArrowLeftIcon aria-hidden />
                Decks
              </Link>
            </Button>
          </>
        }
      />
      {queue.cards.length === 0 ? (
        <EmptyState
          icon={PartyPopperIcon}
          title="All caught up"
          description={
            queue.newAllowance === 0 && params.includeNew
              ? `Nothing due, and you've started your ${settings.newFlashcardsPerDay} new cards for today. Come back tomorrow.`
              : "Nothing due in this deck right now."
          }
          action={
            <Button asChild variant="outline">
              <Link href="/flashcards">Back to decks</Link>
            </Button>
          }
        />
      ) : (
        <StudySession key={selfHref} initialCards={queue.cards} restartHref={selfHref} />
      )}
    </>
  );
}
