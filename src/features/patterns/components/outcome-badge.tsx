import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { AttemptOutcome, DrillRating } from "@/types";

const OUTCOME: Record<AttemptOutcome, { label: string; className: string }> = {
  solved_clean: { label: "Solved", className: "border-success/30 bg-success/10 text-success" },
  solved_hints: {
    label: "With hints",
    className: "border-warning/40 bg-warning/10 text-warning-foreground dark:text-warning",
  },
  read_solution: { label: "Read solution", className: "border-destructive/30 bg-destructive/10 text-destructive" },
  failed: { label: "Failed", className: "border-destructive/30 bg-destructive/10 text-destructive" },
};

/** Latest attempt outcome. Server-safe. */
export function OutcomeBadge({ outcome, className }: { outcome: AttemptOutcome; className?: string }) {
  const o = OUTCOME[outcome];
  return (
    <Badge variant="outline" className={cn(o.className, className)}>
      {o.label}
    </Badge>
  );
}

const RATING: Record<DrillRating, { label: string; className: string }> = {
  perfect: { label: "Perfect", className: "border-success/30 bg-success/10 text-success" },
  minor_slip: {
    label: "Minor slip",
    className: "border-warning/40 bg-warning/10 text-warning-foreground dark:text-warning",
  },
  forgot: { label: "Forgot", className: "border-destructive/30 bg-destructive/10 text-destructive" },
};

/** Drill self-rating. Server-safe. */
export function DrillRatingBadge({ rating, className }: { rating: DrillRating; className?: string }) {
  const r = RATING[rating];
  return (
    <Badge variant="outline" className={cn(r.className, className)}>
      {r.label}
    </Badge>
  );
}
