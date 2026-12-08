import { Button } from "@/web/components/shell/button";

/**
 * A button that shows or hides something beside it (the note list, the pages under a page), its
 * state in `aria-expanded`. Unlike a popup trigger (`data-open`), it stays flat while expanded:
 * the icon says the state (a chevron turned, a panel open or closed).
 */
export function DisclosureButton({
  size = "icon",
  ...props
}: React.ComponentProps<typeof Button> & { "aria-expanded": boolean }) {
  return <Button data-slot="pad-disclosure-button" variant="ghost" size={size} {...props} />;
}
