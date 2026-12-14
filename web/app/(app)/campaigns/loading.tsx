import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading campaigns" className="grid gap-6">
      <Skeleton className="h-10 w-40" />
      <Skeleton className="h-9 w-full max-w-2xl" />
      <Skeleton className="h-[32rem]" />
    </div>
  );
}
