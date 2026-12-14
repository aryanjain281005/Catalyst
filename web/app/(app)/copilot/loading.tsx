import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading Copilot" className="grid max-w-3xl gap-8">
      <Skeleton className="h-20 w-full max-w-lg" />
      <Skeleton className="h-56" />
    </div>
  );
}
