import { ContextMenu as ContextMenuPrimitive } from "@base-ui/react/context-menu";

import { holdKeysUntilFocusMoves } from "@/shared/ui/helpers/held-keys";
import { cn } from "@/shared/ui/helpers/utils";
import {
  DropdownMenuCheckboxItem,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/shared/ui/primitives/dropdown-menu";
import { OpenStateSlot } from "@/shared/ui/primitives/render";

const holdingKeys =
  <Details extends { reason: string; isCanceled: boolean }>(
    onOpenChange: ((open: boolean, details: Details) => void) | undefined,
  ) =>
  (open: boolean, details: Details) => {
    onOpenChange?.(open, details);
    if (open && !details.isCanceled && details.reason !== "trigger-hover")
      holdKeysUntilFocusMoves();
  };

/**
 * A context menu opened by right-click, closing immediately with no animate-out phase.
 */
function ContextMenu({ onOpenChange, ...props }: ContextMenuPrimitive.Root.Props) {
  return (
    <ContextMenuPrimitive.Root
      data-slot="pad-context-menu"
      onOpenChange={holdingKeys(onOpenChange)}
      {...props}
    />
  );
}

const isTouchContextMenu = (nativeEvent: Event) =>
  "pointerType" in nativeEvent && (nativeEvent as PointerEvent).pointerType === "touch";

/**
 * Right-click area for a context menu. Passes Shift+right-click through to the native browser menu
 * and disables Base UI's touch long-press timer so mobile scrolling and selection stay native.
 */
function ContextMenuTrigger({
  render,
  style,
  onContextMenu,
  onTouchStart,
  ...props
}: ContextMenuPrimitive.Trigger.Props) {
  return (
    <ContextMenuPrimitive.Trigger
      // Preserve the rendered surface's own data-slot (pad-row, pad-card, pad-rail-entry).
      {...(!render && { "data-slot": "pad-context-menu-trigger" })}
      render={(triggerProps, state) => (
        <OpenStateSlot
          render={render}
          props={triggerProps}
          open={state.open}
          defaultTagName="div"
        />
      )}
      style={(state) => ({
        WebkitTouchCallout: "default",
        ...(typeof style === "function" ? style(state) : style),
      })}
      onContextMenu={(event) => {
        onContextMenu?.(event);
        if (event.shiftKey || isTouchContextMenu(event.nativeEvent)) {
          event.preventBaseUIHandler();
          // Stop before Base UI's document-level contextmenu listener calls preventDefault().
          event.nativeEvent.stopPropagation();
        }
      }}
      onTouchStart={(event) => {
        onTouchStart?.(event);
        // Right-click is a desktop mouse shortcut; touch keeps the visible RowMenuButton (⋯).
        event.preventBaseUIHandler();
      }}
      {...props}
    />
  );
}

function ContextMenuContent({
  align = "start",
  alignOffset = 0,
  side = "bottom",
  sideOffset = 2,
  className,
  ...props
}: ContextMenuPrimitive.Popup.Props &
  Pick<ContextMenuPrimitive.Positioner.Props, "align" | "alignOffset" | "side" | "sideOffset">) {
  return (
    <ContextMenuPrimitive.Portal>
      <ContextMenuPrimitive.Positioner
        className="isolate z-50 outline-none"
        align={align}
        alignOffset={alignOffset}
        side={side}
        sideOffset={sideOffset}
      >
        <ContextMenuPrimitive.Popup
          data-slot="pad-context-menu-content"
          className={cn(
            "z-50 max-h-(--available-height) w-auto min-w-32 origin-(--transform-origin) overflow-x-hidden overflow-y-auto rounded-md bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10 duration-100 outline-none data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95",
            className,
          )}
          {...props}
        />
      </ContextMenuPrimitive.Positioner>
    </ContextMenuPrimitive.Portal>
  );
}

export {
  ContextMenu,
  ContextMenuTrigger,
  ContextMenuContent,
  DropdownMenuGroup as ContextMenuGroup,
  DropdownMenuLabel as ContextMenuLabel,
  DropdownMenuItem as ContextMenuItem,
  DropdownMenuCheckboxItem as ContextMenuCheckboxItem,
  DropdownMenuRadioGroup as ContextMenuRadioGroup,
  DropdownMenuRadioItem as ContextMenuRadioItem,
  DropdownMenuSeparator as ContextMenuSeparator,
  DropdownMenuShortcut as ContextMenuShortcut,
  DropdownMenuSub as ContextMenuSub,
  DropdownMenuSubTrigger as ContextMenuSubTrigger,
  DropdownMenuSubContent as ContextMenuSubContent,
};
