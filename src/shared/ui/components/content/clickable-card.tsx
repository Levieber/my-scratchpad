import { mergeProps, type RenderComponentProps, useRender } from "@/shared/ui/components/render";
import { cn } from "@/shared/ui/helpers/utils";

/** A card's sheet: its edge lifts on hover and is marked while it is the one open. A framed Row shares it. */
export const CARD_SURFACE =
  "border-border bg-card hover:border-primary/50 data-current:border-primary";

/**
 * A card that opens one thing (a note in the grid, on a board): a surface whose CoverButton
 * stretches over it, so a click anywhere opens it and the card is still one button for the
 * keyboard and screen readers. Outlined in the brand color while it is the one open.
 */
export function ClickableCard({
  current = false,
  className,
  render,
  ...props
}: RenderComponentProps<"div"> & { current?: boolean }) {
  return useRender({
    defaultTagName: "div",
    render,
    props: mergeProps<"div">(
      {
        "data-slot": "pad-card",
        className: cn(
          "group/row relative flex flex-col rounded-lg border",
          CARD_SURFACE,
          className,
        ),
      } as Record<string, unknown>,
      props,
    ),
    state: { current },
  });
}

/**
 * The button naming what a card, a list row or a table row opens: its ::after covers the nearest
 * positioned ancestor (the ClickableCard, the row), and draws the focus ring there. Anything else
 * clickable inside (a NoteMenu, ParentPage) sits above it with `relative z-10`. `render` makes it
 * another element that opens (a link, NoteOpen). A target's height even on one line: the cover is
 * the card or the row, the title the button.
 */
export function CoverButton({ className, render, ...props }: RenderComponentProps<"button">) {
  return useRender({
    defaultTagName: "button",
    render,
    props: mergeProps<"button">(
      {
        "data-slot": "pad-cover-button",
        ...(!render && { type: "button" as const }),
        className: cn(
          "min-h-6 min-w-0 flex-1 text-left font-semibold wrap-anywhere after:absolute after:inset-0 after:rounded-lg focus-ring-cover",
          className,
        ),
      } as Record<string, unknown>,
      props,
    ),
  });
}
