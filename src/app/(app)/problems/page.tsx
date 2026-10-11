// OWNED BY: Problems session — placeholder from Stage 0
import type { Metadata } from "next";
import { PuzzleIcon } from "lucide-react";

import { EmptyState, PageHeader } from "@/components/shared";

export const metadata: Metadata = { title: "Problems" };

export default function ProblemsPage() {
  return (
    <>
      <PageHeader title="Problems" />
      <EmptyState
        icon={PuzzleIcon}
        title="Coming soon — built in a later stage"
        description="The curated problem set, filterable by pattern, difficulty and status."
      />
    </>
  );
}
