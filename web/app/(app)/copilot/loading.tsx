import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading Copilot" className="grid max-w-3xl gap-8">
      <Skeleton className="h-10 w-64" />
      <Skeleton className="h-56" />
    </div>
  );
}
