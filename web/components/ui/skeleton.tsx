import { cn } from "cn"

function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      className={cn("screen animate-pulse rounded-lg bg-tint text-overprint/25", className)}
      {...props}
    />
  )
}

export { Skeleton }
