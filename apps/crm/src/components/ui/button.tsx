import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import * as React from "react";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-[10px] text-sm font-medium transition-[background,color,box-shadow,filter,transform] active:translate-y-px outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground shadow-[inset_0_1px_0_rgba(255,255,255,.2),0_6px_14px_-8px_var(--glass-shadow)] hover:brightness-110",
        destructive:
          "bg-destructive text-white shadow-[inset_0_1px_0_rgba(255,255,255,.2)] hover:brightness-110",
        outline:
          "border border-input bg-[var(--field)] hover:bg-[color-mix(in_srgb,var(--card)_70%,transparent)] hover:text-accent-foreground",
        secondary:
          "bg-[color-mix(in_srgb,var(--secondary)_75%,transparent)] text-secondary-foreground hover:bg-secondary",
        ghost:
          "hover:bg-[color-mix(in_srgb,var(--card)_35%,transparent)] hover:text-accent-foreground",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "h-9 px-4 py-2",
        sm: "h-8 gap-1.5 rounded-[9px] px-3",
        lg: "h-10 rounded-[12px] px-6",
        icon: "size-9",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: React.ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "button";
  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}
