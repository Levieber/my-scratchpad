import { mergeProps, type RenderComponentProps, useRender } from "@/web/components/shell/render";
import { cn } from "@/web/lib/utils";

/**
 * A row in a list to pick from (a note in the list, a revision in History): flat until hovered,
 * a card's surface while it is the one open (`data-current`). A `framed` row is a sheet of its own
 * all along (a page in the Pages layout): its edge lifts on hover and is marked while it is open,
 * as a card's is. `render` makes it the element its list needs, an <li> or a <button>. A NoteMenu
 * inside shows on its hover.
 */
export function Row({
  current = false,
  framed = false,
  className,
  render,
  ...props
}: RenderComponentProps<"div"> & { current?: boolean; framed?: boolean }) {
  return useRender({
    defaultTagName: "div",
    render,
    props: mergeProps<"div">(
      {
        "data-slot": "pad-row",
        className: cn(
          "group/row rounded-lg border border-transparent hover:bg-card data-current:border-input data-current:bg-card",
          framed && "border-border bg-card hover:border-primary/50 data-current:border-primary",
          className,
        ),
      } as Record<string, unknown>,
      props,
    ),
    state: { current },
  });
}
