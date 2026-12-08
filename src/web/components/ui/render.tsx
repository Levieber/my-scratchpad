import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import type * as React from "react";

export type RenderProp<State = Record<string, unknown>> = useRender.RenderProp<State>;
export type RenderComponentProps<ElementType extends React.ElementType> =
  useRender.ComponentProps<ElementType>;

/**
 * Renders a Base UI popup trigger with `data-open` while open, so callers read the app's own
 * `data-open` attribute rather than Base UI's `data-popup-open`.
 */
export function OpenStateSlot({
  render,
  props,
  open,
  defaultTagName = "button",
}: {
  render: RenderProp<any> | undefined;
  props: React.HTMLAttributes<any> & { ref?: React.Ref<any> | undefined };
  open: boolean;
  defaultTagName?: keyof React.JSX.IntrinsicElements;
}) {
  return useRender({
    defaultTagName,
    render,
    props: open
      ? mergeProps(props as Record<string, unknown>, { "data-open": "" })
      : (props as Record<string, unknown>),
  });
}

export { mergeProps, useRender };
