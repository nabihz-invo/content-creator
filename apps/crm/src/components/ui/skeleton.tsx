import * as React from "react";
import { cn } from "@/lib/utils";

export function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "animate-pulse rounded-[12px] bg-[color-mix(in_srgb,var(--card)_40%,transparent)]",
        className,
      )}
      {...props}
    />
  );
}
