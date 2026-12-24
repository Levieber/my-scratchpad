import { Button } from "@/shared/ui/components/controls/button";
import { cn } from "@/shared/ui/helpers/utils";

// A quiet link, in the app's chrome rather than a note: the footer's links, the breadcrumbs, the
// subpages and backlinks. Underlined faintly, so it reads as a link without color alone, and as
// tall as a tap target. An <a> to go somewhere, a <button> to run code (Export): one look.
const quietLink =
  "inline-block min-h-6 min-w-6 max-w-full truncate rounded-sm align-middle leading-6 text-muted-foreground underline decoration-muted-foreground/40 underline-offset-2 hover:text-foreground hover:decoration-current focus-ring";

export function QuietLink({ className, children, ...props }: React.ComponentProps<"a">) {
  return (
    <a data-slot="pad-quiet-link" className={cn(quietLink, className)} {...props}>
      {children}
    </a>
  );
}

export function QuietLinkButton({ className, ...props }: React.ComponentProps<"button">) {
  return (
    <button
      data-slot="pad-quiet-link"
      type="button"
      className={cn(quietLink, className)}
      {...props}
    />
  );
}

/** A quiet action beside quiet links (a new subpage, a view opened as the search). */
export function QuietButton({ className, ...props }: React.ComponentProps<typeof Button>) {
  return (
    <Button
      data-slot="pad-quiet-button"
      variant="ghost"
      size="xs"
      className={cn("font-normal text-muted-foreground", className)}
      {...props}
    />
  );
}
