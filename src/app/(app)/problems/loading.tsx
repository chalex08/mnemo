import { Skeleton } from "@/components/ui/skeleton";

/** Skeleton for the problems list while rows load. */
export default function ProblemsLoading() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading">
      <div className="mb-6 space-y-2">
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </div>
      <div className="flex flex-wrap gap-2">
        <Skeleton className="h-8 min-w-0 flex-1 basis-56" />
        <Skeleton className="h-8 w-32" />
        <Skeleton className="h-8 w-24 md:hidden" />
      </div>
      <Skeleton className="hidden h-8 w-2/3 md:block" />
      <Skeleton className="h-4 w-44" />
      <div className="space-y-2">
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="h-16 rounded-xl md:h-12" />
        ))}
      </div>
    </div>
  );
}
