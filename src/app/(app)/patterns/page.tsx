// OWNED BY: Patterns session
import type { Metadata } from "next";
import Link from "next/link";
import { DumbbellIcon } from "lucide-react";

import { PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { PatternBrowser } from "@/features/patterns/components/pattern-browser";
import { listPatternsWithProgress } from "@/features/patterns/queries";
import { getCurrentUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Patterns" };

export default async function PatternsPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string | string[] }>;
}) {
  const user = await getCurrentUser();
  const [patterns, { category }] = await Promise.all([listPatternsWithProgress(user.id), searchParams]);

  return (
    <>
      <PageHeader
        title="Patterns"
        description="The core LeetCode patterns in learning order, with your template mastery per language."
        actions={
          <Button asChild variant="outline">
            <Link href="/drills">
              <DumbbellIcon data-icon="inline-start" />
              Drill templates
            </Link>
          </Button>
        }
      />
      <PatternBrowser patterns={patterns} initialCategory={typeof category === "string" ? category : undefined} />
    </>
  );
}
