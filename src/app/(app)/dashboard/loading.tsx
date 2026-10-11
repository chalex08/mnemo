// OWNED BY: Dashboard / progress session
import { Skeleton } from "@/components/ui/skeleton";

/** Dashboard skeleton: header, stat row and the card grid. */
export default function DashboardLoading() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading dashboard">
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <Skeleton className="h-7 w-40" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </div>
        <Skeleton className="h-8 w-56" />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-28 rounded-xl" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        <Skeleton className="h-80 rounded-xl md:col-span-2" />
        <Skeleton className="h-80 rounded-xl md:col-span-2 lg:col-span-1" />
        <Skeleton className="h-56 rounded-xl" />
        <Skeleton className="h-56 rounded-xl" />
        <Skeleton className="h-56 rounded-xl md:col-span-2 lg:col-span-1" />
        <Skeleton className="h-56 rounded-xl md:col-span-2 lg:col-span-3" />
      </div>
    </div>
  );
}
