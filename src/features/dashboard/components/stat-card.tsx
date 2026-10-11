import type { LucideIcon } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export type StatCardProps = {
  label: string;
  icon: LucideIcon;
  /** The headline number/text. */
  value: React.ReactNode;
  /** Small unit or suffix after the value, e.g. "days". */
  unit?: React.ReactNode;
  /** Muted supporting line. */
  hint?: React.ReactNode;
  /** Extra content under the value (e.g. a progress bar). */
  children?: React.ReactNode;
  iconClassName?: string;
  className?: string;
};

/** Compact KPI tile for the dashboard's top row. Server-safe. */
export function StatCard({
  label,
  icon: Icon,
  value,
  unit,
  hint,
  children,
  iconClassName,
  className,
}: StatCardProps) {
  return (
    <Card size="sm" className={cn("min-w-0", className)}>
      <CardContent className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-xs font-medium tracking-wide text-muted-foreground uppercase">
            {label}
          </span>
          <Icon className={cn("size-4 shrink-0 text-muted-foreground", iconClassName)} aria-hidden />
        </div>
        <div className="flex flex-wrap items-baseline gap-x-1.5">
          <span className="text-2xl font-semibold tracking-tight tabular-nums">{value}</span>
          {unit ? <span className="text-sm text-muted-foreground">{unit}</span> : null}
        </div>
        {children}
        {hint ? <p className="text-xs text-muted-foreground text-pretty">{hint}</p> : null}
      </CardContent>
    </Card>
  );
}

export type ProgressBarProps = {
  /** 0–1. */
  value: number;
  label: string;
  className?: string;
  barClassName?: string;
};

/** Thin horizontal progress meter. Server-safe. */
export function ProgressBar({ value, label, className, barClassName }: ProgressBarProps) {
  const pct = Math.round(Math.min(1, Math.max(0, value || 0)) * 100);
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      className={cn("h-1.5 w-full overflow-hidden rounded-full bg-muted", className)}
    >
      <div className={cn("h-full rounded-full bg-primary", barClassName)} style={{ width: `${pct}%` }} />
    </div>
  );
}
