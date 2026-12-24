import { mergeProps, type RenderComponentProps, useRender } from "@/shared/ui/components/render";
import { cn } from "@/shared/ui/helpers/utils";

/** The label over a part of a list (Pinned, Today, a board's column): small, uppercase, muted. */
export function SectionLabel({ className, render, ...props }: RenderComponentProps<"h2">) {
  return useRender({
    defaultTagName: "h2",
    render,
    props: mergeProps<"h2">(
      {
        "data-slot": "pad-section-label",
        className: cn(
          "text-label font-semibold tracking-wider text-muted-foreground uppercase",
          className,
        ),
      } as Record<string, unknown>,
      props,
    ),
  });
}
