import { Loader2Icon } from "lucide-react";
import { type ComponentProps, useEffect } from "react";

import { cn } from "@/shared/ui/helpers/utils";
import { working } from "@/shared/ui/helpers/working";
import { Button as BaseButton, buttonVariants } from "@/shared/ui/primitives/button";

type BaseProps = ComponentProps<typeof BaseButton>;

export type ButtonProps = Omit<BaseProps, "variant"> & {
  variant?: "default" | "outline" | "secondary" | "ghost" | "link" | undefined;
  /** Marks a destructive action (delete, revoke): tinted on default, red on outline or ghost hover. */
  destructive?: boolean | undefined;
  /**
   * Waiting on the server: a spinner in place of its icon, announced once by `ActionStatus`. It
   * keeps its name and its focus, and a click does nothing, so it can't be sent twice.
   */
  pending?: boolean | undefined;
};

/** The app's button: one API (`destructive`, `disabled`, `render`) over the primitive layer. */
export function Button({
  variant = "default",
  destructive = false,
  pending = false,
  className,
  children,
  onClick,
  ...props
}: ButtonProps) {
  useEffect(() => {
    if (!pending) return () => {};
    working.set(working.get() + 1);
    return () => working.set(working.get() - 1);
  }, [pending]);
  const resolved = destructive && variant === "default" ? "destructive" : variant;
  return (
    <BaseButton
      data-slot="pad-button"
      variant={resolved}
      {...(pending && { "aria-busy": true, "aria-disabled": true, "data-pending": "" })}
      onClick={pending ? undefined : onClick}
      className={cn(
        "data-pending:[&_svg:not([data-slot=pad-spinner])]:hidden",
        destructive && variant === "ghost" && "hover:text-destructive",
        destructive && variant === "outline" && "text-destructive hover:text-destructive",
        className,
      )}
      {...props}
    >
      {pending && (
        <Loader2Icon
          data-slot="pad-spinner"
          aria-hidden
          className="animate-spin motion-reduce:animate-none"
        />
      )}
      {children}
    </BaseButton>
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
