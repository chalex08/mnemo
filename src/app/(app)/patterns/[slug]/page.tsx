// OWNED BY: Patterns session — placeholder from Stage 0
import type { Metadata } from "next";
import { ShapesIcon } from "lucide-react";

import { EmptyState, PageHeader } from "@/components/shared";

export const metadata: Metadata = { title: "Pattern" };

export default async function PatternDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return (
    <>
      <PageHeader title="Pattern" description={slug} />
      <EmptyState
        icon={ShapesIcon}
        title="Coming soon — built in a later stage"
        description="Pattern deep-dive: when to use it, the canonical template in C++ and Python, and linked problems."
      />
    </>
  );
}
