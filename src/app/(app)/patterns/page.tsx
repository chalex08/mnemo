// OWNED BY: Patterns session — placeholder from Stage 0
import type { Metadata } from "next";
import { ShapesIcon } from "lucide-react";

import { EmptyState, PageHeader } from "@/components/shared";

export const metadata: Metadata = { title: "Patterns" };

export default function PatternsPage() {
  return (
    <>
      <PageHeader title="Patterns" />
      <EmptyState
        icon={ShapesIcon}
        title="Coming soon — built in a later stage"
        description="Every LeetCode pattern with its trigger signals, template and your memorisation progress."
      />
    </>
  );
}
