// OWNED BY: Sprints session — placeholder from Stage 0
import type { Metadata } from "next";
import { ZapIcon } from "lucide-react";

import { EmptyState, PageHeader } from "@/components/shared";

export const metadata: Metadata = { title: "Sprints" };

export default function SprintsPage() {
  return (
    <>
      <PageHeader title="Sprints" />
      <EmptyState
        icon={ZapIcon}
        title="Coming soon — built in a later stage"
        description="Timed recognition sprints: see a problem, name the pattern, beat the clock."
      />
    </>
  );
}
