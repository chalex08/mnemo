import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="space-y-6" aria-busy aria-label="Loading problem">
      <div className="space-y-2">
        <Skeleton className="h-7 w-2/3 max-w-md" />
        <Skeleton className="h-5 w-16" />
      </div>
      <Skeleton className="h-16 w-full max-w-prose" />
      <Skeleton className="h-32 w-full rounded-xl" />
      <Skeleton className="h-48 w-full rounded-xl" />
    </div>
  );
}
