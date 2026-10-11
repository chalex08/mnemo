// OWNED BY: Problems session — placeholder from Stage 0
import type { Metadata } from "next";
import { PuzzleIcon } from "lucide-react";

import { EmptyState, PageHeader } from "@/components/shared";

export const metadata: Metadata = { title: "Problem" };

export default async function ProblemDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return (
    <>
      <PageHeader title="Problem" description={slug} />
      <EmptyState
        icon={PuzzleIcon}
        title="Coming soon — built in a later stage"
        description="Solve a problem in the editor, log your attempt and capture mistakes."
      />
    </>
  );
}
