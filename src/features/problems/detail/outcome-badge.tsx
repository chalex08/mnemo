import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { AttemptOutcome } from "@/types";

import { OUTCOME_LABELS } from "../attempt-logic";

const OUTCOME_CLASSES: Record<AttemptOutcome, string> = {
  solved_clean: "border-success/40 bg-success/10 text-success-foreground dark:text-success",
  solved_hints: "border-warning/40 bg-warning/10 text-warning-foreground dark:text-warning",
  read_solution: "border-border text-muted-foreground",
  failed: "border-destructive/40 bg-destructive/10 text-destructive",
};

/** Coloured pill for an attempt outcome. Server-safe. */
export function OutcomeBadge({ outcome, className }: { outcome: AttemptOutcome; className?: string }) {
  return (
    <Badge variant="outline" className={cn(OUTCOME_CLASSES[outcome], className)}>
      {OUTCOME_LABELS[outcome]}
    </Badge>
  );
}
