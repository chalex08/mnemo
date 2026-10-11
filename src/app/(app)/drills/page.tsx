// OWNED BY: Template drills session — placeholder from Stage 0
import type { Metadata } from "next";
import { DumbbellIcon } from "lucide-react";

import { EmptyState, PageHeader } from "@/components/shared";

export const metadata: Metadata = { title: "Drills" };

export default function DrillsPage() {
  return (
    <>
      <PageHeader title="Template drills" />
      <EmptyState
        icon={DumbbellIcon}
        title="Coming soon — built in a later stage"
        description="Write pattern templates from memory, compare against the reference and rate your recall."
      />
    </>
  );
}
