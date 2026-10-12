// OWNED BY: Template drills session
import type { Metadata } from "next";

import { PageHeader } from "@/components/shared";
import { DrillWorkbench } from "@/features/drills/components/drill-workbench";
import { getDrillPatterns, getDueTemplates } from "@/features/drills/queries";
import { getCurrentUser } from "@/lib/auth";
import { isLanguage } from "@/lib/language";

export const metadata: Metadata = { title: "Drills" };

type SearchParams = { pattern?: string | string[]; language?: string | string[]; from?: string | string[] };

export default async function DrillsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await getCurrentUser();
  const [sp, patterns, due] = await Promise.all([searchParams, getDrillPatterns(user.id), getDueTemplates(user.id)]);
  const pattern = typeof sp.pattern === "string" ? sp.pattern : undefined;
  const language = typeof sp.language === "string" && isLanguage(sp.language) ? sp.language : undefined;

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader
        title="Template drills"
        description="Write pattern templates from memory, compare against the reference (or your own template) and rate your recall."
      />
      <DrillWorkbench
        // Remount when the query changes (e.g. navigating from a pattern page while already here).
        key={`${pattern ?? ""}-${language ?? ""}`}
        patterns={patterns}
        due={due}
        initialPatternSlug={pattern}
        initialLanguage={language}
        fromToday={sp.from === "today"}
      />
    </div>
  );
}
