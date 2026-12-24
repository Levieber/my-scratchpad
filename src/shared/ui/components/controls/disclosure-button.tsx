import { Button } from "@/shared/ui/components/controls/button";
import { Hint } from "@/shared/ui/components/overlays/hint";

/**
 * A button that shows or hides something beside it (the note list, the pages under a page), its
 * state in `aria-expanded`. Unlike a popup trigger (`data-open`), it stays flat while expanded:
 * the icon says the state (a chevron turned, a panel open or closed). A `label` names an
 * icon-only one and is its tooltip, as `IconButton`'s is.
 */
export function DisclosureButton({
  size = "icon",
  label,
  ...props
}: React.ComponentProps<typeof Button> & { "aria-expanded": boolean; label?: string }) {
  const button = (
    <Button
      data-slot="pad-disclosure-button"
      variant="ghost"
      size={size}
      aria-label={label}
      {...props}
    />
  );
  return label ? <Hint label={label}>{button}</Hint> : button;
}
