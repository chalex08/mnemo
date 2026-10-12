// OWNED BY: Patterns session
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";

import { PageHeader } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DrillHistory } from "@/features/patterns/components/drill-history";
import { FriendsMastered } from "@/features/patterns/components/friends-mastered";
import { LinkedProblems } from "@/features/patterns/components/linked-problems";
import { TemplateSection } from "@/features/patterns/components/template-section";
import { Markdown } from "@/features/patterns/markdown";
import {
  getDrillHistory,
  getFriendsWhoMastered,
  getLinkedProblems,
  getPatternBySlug,
  getPatternMastery,
} from "@/features/patterns/queries";
import { getCurrentUser } from "@/lib/auth";
import { pitfallsOf, templatesOf } from "@/features/patterns/language-fields";
import { getCustomTemplates } from "@/features/patterns/user-templates";
import { isLanguage } from "@/lib/language";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ hl?: string | string[]; hp?: string | string[] }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const pattern = await getPatternBySlug(slug);
  return { title: pattern?.name ?? "Pattern" };
}

export default async function PatternDetailPage({ params, searchParams }: Props) {
  const user = await getCurrentUser();
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const pattern = await getPatternBySlug(slug);
  if (!pattern) notFound();

  const historyLanguage = typeof sp.hl === "string" && isLanguage(sp.hl) ? sp.hl : undefined;
  const historyPage = Math.max(1, Number.parseInt(typeof sp.hp === "string" ? sp.hp : "1", 10) || 1);

  const [mastery, linkedProblems, friends, history, custom] = await Promise.all([
    getPatternMastery(user.id, pattern.id),
    getLinkedProblems(user.id, pattern.id),
    getFriendsWhoMastered(user.id, pattern.id),
    getDrillHistory(user.id, pattern.id, { language: historyLanguage, page: historyPage }),
    getCustomTemplates(user.id, [pattern.id]),
  ]);

  return (
    <div className="mx-auto w-full max-w-4xl">
      <Link
        href="/patterns"
        className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeftIcon className="size-4" aria-hidden />
        All patterns
      </Link>
      <PageHeader
        title={pattern.name}
        description={pattern.summary}
        actions={<Badge variant="outline">{pattern.category}</Badge>}
      />

      <div className="space-y-6">
        <FriendsMastered friends={friends} />

        {pattern.triggers.length ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Trigger signals</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="list-disc space-y-1.5 pl-5 text-sm">
                {pattern.triggers.map((t, i) => (
                  <li key={i}>{t}</li>
                ))}
              </ul>
            </CardContent>
          </Card>
        ) : null}

        <TemplateSection
          patternId={pattern.id}
          slug={pattern.slug}
          referenceTemplates={templatesOf(pattern)}
          customTemplates={custom.get(pattern.id) ?? {}}
          pitfallsCommon={pattern.pitfallsCommon}
          pitfallsByLanguage={pitfallsOf(pattern)}
          mastery={mastery}
        />

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Complexity</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-muted-foreground">Time</dt>
                <dd className="font-mono">{pattern.timeComplexity || "—"}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Space</dt>
                <dd className="font-mono">{pattern.spaceComplexity || "—"}</dd>
              </div>
            </dl>
          </CardContent>
        </Card>

        {pattern.notesMd.trim() ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Notes</CardTitle>
            </CardHeader>
            <CardContent>
              <Markdown source={pattern.notesMd} className="text-sm" />
            </CardContent>
          </Card>
        ) : null}

        <LinkedProblems problems={linkedProblems} />

        <DrillHistory
          slug={pattern.slug}
          rows={history.rows}
          hasMore={history.hasMore}
          page={historyPage}
          language={historyLanguage}
        />
      </div>
    </div>
  );
}
