import type { ComponentProps } from "react";

import {
  MenuAction,
  MenuCheckboxItem,
  MenuItem,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
} from "@/shared/ui/components/overlays/menu";
import {
  ContextMenu as ContextMenuPrimitive,
  ContextMenuContent as ContextMenuPrimitiveContent,
  ContextMenuTrigger as ContextMenuPrimitiveTrigger,
} from "@/shared/ui/primitives/context-menu";

export type ContextMenuProps = Omit<ComponentProps<typeof ContextMenuPrimitive>, "onOpenChange"> & {
  onOpenChange?: ((open: boolean) => void) | undefined;
  /** Runs with the chosen `ContextMenuItem` or `MenuItem`'s `value`. */
  onAction?: ((value: string) => void) | undefined;
};

/**
 * A desktop right-click context menu sharing `Menu`'s `onAction(value)` contract and item
 * components so dropdown menus and context menus stay in sync.
 */
export function ContextMenu({ onAction, onOpenChange, children, ...props }: ContextMenuProps) {
  return (
    <MenuAction value={onAction}>
      <ContextMenuPrimitive
        onOpenChange={onOpenChange ? (open) => onOpenChange(open) : undefined}
        {...props}
      >
        {children}
      </ContextMenuPrimitive>
    </MenuAction>
  );
}

export function ContextMenuTrigger(props: ComponentProps<typeof ContextMenuPrimitiveTrigger>) {
  return <ContextMenuPrimitiveTrigger {...props} />;
}

export function ContextMenuContent(props: ComponentProps<typeof ContextMenuPrimitiveContent>) {
  return <ContextMenuPrimitiveContent data-slot="pad-context-menu-content" {...props} />;
}

export {
  MenuCheckboxItem as ContextMenuCheckboxItem,
  MenuItem as ContextMenuItem,
  MenuRadioGroup as ContextMenuRadioGroup,
  MenuRadioItem as ContextMenuRadioItem,
  MenuSeparator as ContextMenuSeparator,
  MenuSub as ContextMenuSub,
  MenuSubContent as ContextMenuSubContent,
  MenuSubTrigger as ContextMenuSubTrigger,
};
