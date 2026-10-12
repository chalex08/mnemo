import { LanguageBadge, formatDuration } from "@/components/shared";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { LanguageStats } from "@/features/dashboard/types";
import { LANGUAGE_IDS, type Language } from "@/lib/language";

const EMPTY = (language: Language): LanguageStats => ({
  language,
  problemsSolved: 0,
  templatesMastered: 0,
  avgSolveSeconds: null,
});

type Row = { label: string; value: (s: LanguageStats) => string };

const ROWS: Row[] = [
  { label: "Problems solved", value: (s) => String(s.problemsSolved) },
  { label: "Templates mastered", value: (s) => String(s.templatesMastered) },
  {
    label: "Avg. solve time",
    value: (s) => (s.avgSolveSeconds == null ? "—" : formatDuration(s.avgSolveSeconds)),
  },
];

/** Every language side by side. Server-safe (the table primitive is a client module with plain props). */
export function LanguageComparison({ stats }: { stats: LanguageStats[] }) {
  const byLanguage = LANGUAGE_IDS.map((lang) => stats.find((s) => s.language === lang) ?? EMPTY(lang));
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>
            <span className="sr-only">Metric</span>
          </TableHead>
          {byLanguage.map((s) => (
            <TableHead key={s.language} className="px-1.5 text-right">
              <LanguageBadge language={s.language} />
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {ROWS.map((row) => (
          <TableRow key={row.label}>
            <TableCell className="pr-1.5 whitespace-normal text-muted-foreground">{row.label}</TableCell>
            {byLanguage.map((s) => (
              <TableCell key={s.language} className="px-1.5 text-right font-medium tabular-nums">
                {row.value(s)}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
