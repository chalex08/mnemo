import Link from "next/link";
import { ShapesIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export type PatternBadgeProps = {
  /** Pattern display name, e.g. "Sliding window". */
  name: string;
  /** Pattern slug. When given (and no `href`), the badge links to `/patterns/[slug]`. */
  slug?: string;
  /** Explicit link target; overrides the slug link. */
  href?: string;
  className?: string;
};

/** Small pill naming an algorithmic pattern; a link when `slug` or `href` is set. Server-safe. */
export function PatternBadge({ name, slug, href, className }: PatternBadgeProps) {
  const target = href ?? (slug ? `/patterns/${slug}` : undefined);
  const classes = cn(
    "border-primary/25 bg-primary/10 text-primary dark:bg-primary/15",
    target && "hover:bg-primary/20",
    className,
  );
  const content = (
    <>
      <ShapesIcon data-icon="inline-start" aria-hidden />
      {name}
    </>
  );
  if (!target) {
    return (
      <Badge variant="outline" className={classes}>
        {content}
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className={classes} asChild>
      <Link href={target}>{content}</Link>
    </Badge>
  );
}
