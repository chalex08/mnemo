import { cn } from "@/lib/utils";

export type PageHeaderProps = {
  /** Page title, rendered as the page's <h1>. */
  title: React.ReactNode;
  /** One-line supporting text under the title. */
  description?: React.ReactNode;
  /** Buttons/controls aligned right on desktop, stacked under the title on mobile. */
  actions?: React.ReactNode;
  className?: string;
};

/** Standard page heading used at the top of every app page. Server-safe. */
export function PageHeader({ title, description, actions, className }: PageHeaderProps) {
  return (
    <header
      className={cn(
        "mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between",
        className,
      )}
    >
      <div className="min-w-0 space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-balance">{title}</h1>
        {description ? (
          <p className="text-sm text-muted-foreground text-pretty">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}
