import type { ComponentProps } from "react";

import { Button as BaseButton } from "@/web/components/ui/button";
import { cn } from "@/web/lib/utils";

type BaseProps = ComponentProps<typeof BaseButton>;

export type ButtonProps = Omit<BaseProps, "variant"> & {
  variant?: "default" | "outline" | "secondary" | "ghost" | "link" | undefined;
  /** Marks a destructive action (delete, revoke): tinted on default, red on hover when ghost. */
  destructive?: boolean | undefined;
};

/** The app's button: one API (`destructive`, `disabled`, `render`) over the primitive layer. */
export function Button({
  variant = "default",
  destructive = false,
  className,
  ...props
}: ButtonProps) {
  const resolved = destructive && variant === "default" ? "destructive" : variant;
  return (
    <BaseButton
      data-slot="pad-button"
      variant={resolved}
      className={cn(destructive && variant === "ghost" && "hover:text-destructive", className)}
      {...props}
    />
  );
}
