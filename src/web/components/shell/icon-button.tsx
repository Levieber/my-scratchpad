import { Button, type ButtonProps } from "@/web/components/shell/button";
import { Hint } from "@/web/components/shell/hint";
import { ariaKeysOf } from "@/web/lib/keys";

export type IconButtonProps = Omit<ButtonProps, "aria-label" | "size" | "variant"> & {
  /** The accessible name (`aria-label`), also shown in the tooltip unless `hint` says more. */
  label: string;
  /** Tooltip text when it adds to `label`. */
  hint?: string | undefined;
  /** Keyboard shortcut (`"Mod+B"`, lib/keys.ts), shown as keys after the hint and said as its
   * `aria-keyshortcuts`. */
  keys?: string | undefined;
  variant?: "ghost" | "outline" | "default" | "secondary" | undefined;
  size?: "icon" | "icon-sm" | "icon-xs" | "icon-lg" | undefined;
};

/** An icon-only button paired with its tooltip hint and accessible name. */
export function IconButton({
  label,
  hint,
  keys,
  variant = "ghost",
  size = "icon",
  disabled,
  ...props
}: IconButtonProps) {
  return (
    <Hint label={hint ?? label} keys={keys} disabled={Boolean(disabled)}>
      <Button
        variant={variant}
        size={size}
        aria-label={label}
        aria-keyshortcuts={keys && ariaKeysOf(keys)}
        disabled={disabled}
        {...props}
      />
    </Hint>
  );
}
