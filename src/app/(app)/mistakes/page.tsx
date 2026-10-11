// OWNED BY: Mistakes session — placeholder from Stage 0
import type { Metadata } from "next";
import { BugIcon } from "lucide-react";

import { EmptyState, PageHeader } from "@/components/shared";

export const metadata: Metadata = { title: "Mistakes" };

export default function MistakesPage() {
  return (
    <>
      <PageHeader title="Mistakes" />
      <EmptyState
        icon={BugIcon}
        title="Coming soon — built in a later stage"
        description="Your mistake journal, grouped by category, so the same bug never bites twice."
      />
    </>
  );
}
