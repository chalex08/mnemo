import Link from "next/link";
import { BrainIcon } from "lucide-react";

import { cn } from "@/lib/utils";

/** Mnemo wordmark. Links to `href` (default "/today"). */
export function Logo({ href = "/today", className }: { href?: string; className?: string }) {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex items-center gap-2 rounded-md font-semibold tracking-tight outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
        className,
      )}
    >
      <span className="flex size-7 items-center justify-center rounded-lg bg-primary text-primary-foreground">
        <BrainIcon className="size-4" aria-hidden />
      </span>
      <span>Mnemo</span>
    </Link>
  );
}
