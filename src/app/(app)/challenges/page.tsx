// OWNED BY: Social session — placeholder from Stage 0
import type { Metadata } from "next";
import { SwordsIcon } from "lucide-react";

import { EmptyState, PageHeader } from "@/components/shared";

export const metadata: Metadata = { title: "Challenges" };

export default function ChallengesPage() {
  return (
    <>
      <PageHeader title="Challenges" />
      <EmptyState
        icon={SwordsIcon}
        title="Coming soon — built in a later stage"
        description="Challenge a friend to a problem or a sprint and compare results."
      />
    </>
  );
}
