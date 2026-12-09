import type { ComponentProps } from "react";

import { Button as BaseButton, buttonVariants } from "@/web/components/ui/button";
import { cn } from "@/web/lib/utils";

type BaseProps = ComponentProps<typeof BaseButton>;

export type ButtonProps = Omit<BaseProps, "variant"> & {
  variant?: "default" | "outline" | "secondary" | "ghost" | "link" | undefined;
  /** Marks a destructive action (delete, revoke): tinted on default, red on outline or ghost hover. */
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
      className={cn(
        destructive && variant === "ghost" && "hover:text-destructive",
        destructive && variant === "outline" && "text-destructive hover:text-destructive",
        className,
      )}
      {...props}
    />
  );
}

/** A link drawn as a button: keeps native `<a>` semantics (role="link", open in new tab). */
export function LinkButton({
  variant = "outline",
  size = "default",
  className,
  children,
  ...props
}: ComponentProps<"a"> & Pick<ButtonProps, "variant" | "size">) {
  return (
    <a
      data-slot="pad-button"
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    >
      {children}
    </a>
  );
}
