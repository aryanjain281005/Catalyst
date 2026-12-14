import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/** The browser's own select: works on every device and with every screen reader. */
export function NativeSelect({ className, ...props }: React.ComponentProps<"select">) {
  return (
    <span className={cn("relative inline-grid", className)}>
      <select
        className="h-full min-h-10 w-full appearance-none rounded-lg border border-input bg-card pr-9 pl-3 text-base transition-colors outline-none hover:border-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 md:text-sm"
        {...props}
      />
      <ChevronDown className="pointer-events-none absolute inset-y-0 right-3 my-auto size-4" aria-hidden />
    </span>
  );
}
