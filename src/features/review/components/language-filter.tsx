import Link from "next/link";

import { LANGUAGES, type Language } from "@/lib/language";
import { cn } from "@/lib/utils";

export type LanguageFilterProps = {
  /** The user's global language. */
  globalLanguage: Language;
  /** Whether `?languages=both` is active. */
  both: boolean;
  /** Current search params (other params are kept in the links). */
  searchParams: Record<string, string | string[] | undefined>;
  /** Path the links point to (default "/today"). */
  pathname?: string;
};

function buildHref(pathname: string, searchParams: LanguageFilterProps["searchParams"], both: boolean): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(searchParams)) {
    if (key === "languages" || value === undefined) continue;
    for (const v of Array.isArray(value) ? value : [value]) params.append(key, v);
  }
  if (both) params.set("languages", "both");
  const qs = params.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}

/** Segmented link group: "<Global language> only" | "Both languages". Server-safe. */
export function LanguageFilter({ globalLanguage, both, searchParams, pathname = "/today" }: LanguageFilterProps) {
  const options = [
    { label: `${LANGUAGES[globalLanguage].displayName} only`, active: !both, href: buildHref(pathname, searchParams, false) },
    { label: "Both languages", active: both, href: buildHref(pathname, searchParams, true) },
  ];
  return (
    <nav aria-label="Language filter" className="inline-flex rounded-lg border bg-muted/40 p-0.5 text-sm">
      {options.map((o) => (
        <Link
          key={o.label}
          href={o.href}
          scroll={false}
          aria-current={o.active ? "page" : undefined}
          className={cn(
            "inline-flex h-7 items-center rounded-md px-3 font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
            o.active ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {o.label}
        </Link>
      ))}
    </nav>
  );
}
