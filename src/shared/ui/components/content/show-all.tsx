import { DisclosureButton } from "@/shared/ui/components/controls/disclosure-button";
import { t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";

/**
 * Shows the rest of a list that keeps to its first few (`useShowAll`), and puts it away again:
 * "Show all 36", then "Show less". Quiet, as what it adds to is what one came for.
 */
export function ShowAll({
  all,
  fewer = t.common.showLess,
  open,
  onOpenChange,
  className,
}: {
  /** What it says while the list is cut: "Show all 36". */
  all: string;
  /** What it says once the list is whole. */
  fewer?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  className?: string;
}) {
  return (
    <DisclosureButton
      data-slot="pad-show-all"
      size="xs"
      aria-expanded={open}
      className={cn("font-normal text-muted-foreground", className)}
      onClick={() => onOpenChange(!open)}
    >
      {open ? fewer : all}
    </DisclosureButton>
  );
}
