import { mergeProps, type RenderComponentProps, useRender } from "@/shared/ui/components/render";
import { cn } from "@/shared/ui/helpers/utils";

/**
 * What a list says in place of its items, or after them: empty ("No matches."), loading, or cut
 * short ("The 200 most recently changed…"). Spaced as a row is, so it sits where one would.
 */
export function ListMessage({ className, render, ...props }: RenderComponentProps<"p">) {
  return useRender({
    defaultTagName: "p",
    render,
    props: mergeProps<"p">(
      {
        "data-slot": "pad-list-message",
        className: cn("p-2.5 text-xs text-muted-foreground", className),
      } as Record<string, unknown>,
      props,
    ),
  });
}
