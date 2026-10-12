import Link from "next/link";

import type { MasteryView } from "@/features/dashboard/types";
import { LANGUAGE_IDS } from "@/lib/language";
import { cn } from "@/lib/utils";

import { viewLabel } from "./format";

const VIEWS: MasteryView[] = [...LANGUAGE_IDS, "combined"];

/** Segmented link group (styled like shadcn Tabs) that sets `?view=`. Server-safe. */
export function ViewTabs({ current, className }: { current: MasteryView; className?: string }) {
  return (
    <nav
      aria-label="Mastery view"
      className={cn(
        "inline-flex h-8 w-fit items-center rounded-lg bg-muted p-[3px] text-muted-foreground",
        className,
      )}
    >
      {VIEWS.map((view) => {
        const active = view === current;
        return (
          <Link
            key={view}
            href={`/dashboard?view=${view}`}
            scroll={false}
            aria-current={active ? "page" : undefined}
            className={cn(
              "inline-flex h-full items-center justify-center rounded-md border border-transparent px-3 text-sm font-medium whitespace-nowrap transition-all",
              "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
              active
                ? "bg-background text-foreground shadow-sm dark:border-input dark:bg-input/30"
                : "text-foreground/60 hover:text-foreground dark:text-muted-foreground dark:hover:text-foreground",
            )}
          >
            {viewLabel(view)}
          </Link>
        );
      })}
    </nav>
  );
}
