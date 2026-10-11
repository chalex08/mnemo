// OWNED BY: Flashcards session — placeholder from Stage 0
import type { Metadata } from "next";
import { LayersIcon } from "lucide-react";

import { EmptyState, PageHeader } from "@/components/shared";

export const metadata: Metadata = { title: "Flashcards" };

export default function FlashcardsPage() {
  return (
    <>
      <PageHeader title="Flashcards" />
      <EmptyState
        icon={LayersIcon}
        title="Coming soon — built in a later stage"
        description="Spaced-repetition decks for triggers, syntax and complexity."
      />
    </>
  );
}
