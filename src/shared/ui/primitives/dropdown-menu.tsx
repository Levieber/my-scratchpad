import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import { ChevronRightIcon, CheckIcon } from "lucide-react";
import * as React from "react";

import { followsFocus } from "@/shared/ui/helpers/focus-follows";
import { holdKeysUntilFocusMoves } from "@/shared/ui/helpers/held-keys";
import { cn } from "@/shared/ui/helpers/utils";
import { OpenStateSlot } from "@/shared/ui/primitives/render";

// Keys pressed as a menu opens wait for focus to reach it (shared/ui/helpers/held-keys.ts). A menu that hovering
// opened takes no focus, so its keys aren't held, nor those of an opening the caller canceled.
const holdingKeys =
  <Details extends { reason: string; isCanceled: boolean }>(
    onOpenChange: ((open: boolean, details: Details) => void) | undefined,
  ) =>
  (open: boolean, details: Details) => {
    onOpenChange?.(open, details);
    if (open && !details.isCanceled && details.reason !== "trigger-hover")
      holdKeysUntilFocusMoves();
  };

// The trigger of a menu whose trigger takes `focusKey`, for its content's `finalFocus`; a submenu
// has none, its focus goes back to the item that opened it.
const FollowedTrigger = React.createContext<React.RefObject<HTMLElement | null> | null>(null);

// A menu closes at once, with no animation out: while it faded, it still took clicks and showed
// as open to a screen reader, and focus came back to its trigger only once it had gone.
function DropdownMenu({ onOpenChange, ...props }: MenuPrimitive.Root.Props) {
  const triggerRef = React.useRef<HTMLElement | null>(null);
  return (
    <FollowedTrigger value={triggerRef}>
      <MenuPrimitive.Root
        data-slot="pad-menu"
        onOpenChange={holdingKeys(onOpenChange)}
        {...props}
      />
    </FollowedTrigger>
  );
}

function DropdownMenuPortal({ ...props }: MenuPrimitive.Portal.Props) {
  return <MenuPrimitive.Portal data-slot="pad-menu-portal" {...props} />;
}

const isExpanded = (trigger: Element) => trigger.getAttribute("aria-expanded") === "true";

/**
 * `focusKey` names what the trigger stands for (a note's Options: "note-menu:<id>"). An item that
 * draws it elsewhere (Pin into Pinned, Move to another column) remounts the trigger, and focus
 * follows it to its new place (shared/ui/helpers/focus-follows.ts). The menu then sends focus back to this
 * trigger only: gone, Base UI would pick whatever had focus before (the search box) ahead of it.
 */
function DropdownMenuTrigger({
  focusKey,
  ref,
  render,
  onMouseDown,
  onClick,
  ...props
}: MenuPrimitive.Trigger.Props & { focusKey?: string }) {
  const triggerRef = React.use(FollowedTrigger);
  const follow = React.useCallback(
    (el: HTMLElement | null) => {
      if (!focusKey || !triggerRef) return undefined;
      triggerRef.current = el;
      return followsFocus(focusKey)(el);
    },
    [focusKey, triggerRef],
  );
  // Pressed with a mouse or a finger, the menu opens only on the next frame: if the click comes
  // first, its keys are held from there (not from the press, which moves focus to the trigger). A
  // press that lasted has opened it by then, and one that closes it opens nothing.
  const opening = React.useRef(false);
  return (
    <MenuPrimitive.Trigger
      data-slot="pad-menu-trigger"
      ref={focusKey ? follow : ref}
      render={(triggerProps, state) => (
        <OpenStateSlot render={render} props={triggerProps} open={state.open} />
      )}
      onMouseDown={(event) => {
        opening.current = event.button === 0 && !isExpanded(event.currentTarget);
        onMouseDown?.(event);
      }}
      onClick={(event) => {
        if (opening.current && !isExpanded(event.currentTarget)) holdKeysUntilFocusMoves();
        opening.current = false;
        onClick?.(event);
      }}
      {...props}
    />
  );
}

function DropdownMenuContent({
  align = "start",
  alignOffset = 0,
  side = "bottom",
  sideOffset = 4,
  className,
  finalFocus,
  ...props
}: MenuPrimitive.Popup.Props &
  Pick<MenuPrimitive.Positioner.Props, "align" | "alignOffset" | "side" | "sideOffset">) {
  const triggerRef = React.use(FollowedTrigger);
  return (
    <MenuPrimitive.Portal>
      <MenuPrimitive.Positioner
        className="isolate z-50 outline-none"
        align={align}
        alignOffset={alignOffset}
        side={side}
        sideOffset={sideOffset}
      >
        <MenuPrimitive.Popup
          data-slot="pad-menu-content"
          finalFocus={finalFocus ?? triggerRef ?? undefined}
          className={cn(
            "z-50 max-h-(--available-height) w-(--anchor-width) min-w-32 origin-(--transform-origin) overflow-x-hidden overflow-y-auto rounded-md bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10 duration-100 outline-none data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95",
            className,
          )}
          {...props}
        />
      </MenuPrimitive.Positioner>
    </MenuPrimitive.Portal>
  );
}

function DropdownMenuGroup({ ...props }: MenuPrimitive.Group.Props) {
  return <MenuPrimitive.Group data-slot="pad-menu-group" {...props} />;
}

function DropdownMenuLabel({
  className,
  inset,
  ...props
}: MenuPrimitive.GroupLabel.Props & {
  inset?: boolean;
}) {
  return (
    <MenuPrimitive.GroupLabel
      data-slot="pad-menu-label"
      data-inset={inset}
      className={cn(
        "px-2 py-1.5 text-xs font-medium text-muted-foreground data-inset:pl-8",
        className,
      )}
      {...props}
    />
  );
}

function DropdownMenuItem({
  className,
  inset,
  variant = "default",
  ...props
}: MenuPrimitive.Item.Props & {
  inset?: boolean;
  variant?: "default" | "destructive";
}) {
  return (
    <MenuPrimitive.Item
      data-slot="pad-menu-item"
      data-inset={inset}
      data-variant={variant}
      className={cn(
        "group/dropdown-menu-item relative flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground not-data-[variant=destructive]:focus:**:text-accent-foreground data-inset:pl-8 data-[variant=destructive]:text-destructive data-[variant=destructive]:focus:bg-destructive/10 data-[variant=destructive]:focus:text-destructive dark:data-[variant=destructive]:focus:bg-destructive/20 data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 data-[variant=destructive]:*:[svg]:text-destructive",
        className,
      )}
      {...props}
    />
  );
}

function DropdownMenuSub({ onOpenChange, ...props }: MenuPrimitive.SubmenuRoot.Props) {
  return (
    <FollowedTrigger value={null}>
      <MenuPrimitive.SubmenuRoot
        data-slot="pad-menu-sub"
        onOpenChange={holdingKeys(onOpenChange)}
        {...props}
      />
    </FollowedTrigger>
  );
}

function DropdownMenuSubTrigger({
  className,
  inset,
  children,
  render,
  ...props
}: MenuPrimitive.SubmenuTrigger.Props & {
  inset?: boolean;
}) {
  return (
    <MenuPrimitive.SubmenuTrigger
      data-slot="pad-menu-sub-trigger"
      data-inset={inset}
      render={(triggerProps, state) => (
        <OpenStateSlot
          render={render}
          props={triggerProps}
          open={state.open}
          defaultTagName="div"
        />
      )}
      className={cn(
        "flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground not-data-[variant=destructive]:focus:**:text-accent-foreground data-inset:pl-8 data-open:bg-accent data-open:text-accent-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      {...props}
    >
      {children}
      <ChevronRightIcon className="ml-auto" />
    </MenuPrimitive.SubmenuTrigger>
  );
}

function DropdownMenuSubContent({
  align = "start",
  alignOffset = -3,
  side = "right",
  sideOffset = 0,
  className,
  ...props
}: React.ComponentProps<typeof DropdownMenuContent>) {
  return (
    <DropdownMenuContent
      data-slot="pad-menu-sub-content"
      className={cn(
        "w-auto min-w-24 rounded-md bg-popover p-1 text-popover-foreground shadow-lg ring-1 ring-foreground/10 duration-100 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95",
        className,
      )}
      align={align}
      alignOffset={alignOffset}
      side={side}
      sideOffset={sideOffset}
      {...props}
    />
  );
}

function DropdownMenuCheckboxItem({
  className,
  children,
  checked,
  inset,
  ...props
}: MenuPrimitive.CheckboxItem.Props & {
  inset?: boolean;
}) {
  return (
    <MenuPrimitive.CheckboxItem
      data-slot="pad-menu-checkbox-item"
      data-inset={inset}
      className={cn(
        "relative flex cursor-default items-center gap-2 rounded-sm py-1.5 pr-8 pl-2 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground focus:**:text-accent-foreground data-inset:pl-8 data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      checked={checked}
      {...props}
    >
      <span
        className="pointer-events-none absolute right-2 flex items-center justify-center"
        data-slot="pad-menu-checkbox-item-indicator"
      >
        <MenuPrimitive.CheckboxItemIndicator>
          <CheckIcon />
        </MenuPrimitive.CheckboxItemIndicator>
      </span>
      {children}
    </MenuPrimitive.CheckboxItem>
  );
}

function DropdownMenuRadioGroup({ ...props }: MenuPrimitive.RadioGroup.Props) {
  return <MenuPrimitive.RadioGroup data-slot="pad-menu-radio-group" {...props} />;
}

function DropdownMenuRadioItem({
  className,
  children,
  inset,
  ...props
}: MenuPrimitive.RadioItem.Props & {
  inset?: boolean;
}) {
  return (
    <MenuPrimitive.RadioItem
      data-slot="pad-menu-radio-item"
      data-inset={inset}
      className={cn(
        "relative flex cursor-default items-center gap-2 rounded-sm py-1.5 pr-8 pl-2 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground focus:**:text-accent-foreground data-inset:pl-8 data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      {...props}
    >
      <span
        className="pointer-events-none absolute right-2 flex items-center justify-center"
        data-slot="pad-menu-radio-item-indicator"
      >
        <MenuPrimitive.RadioItemIndicator>
          <CheckIcon />
        </MenuPrimitive.RadioItemIndicator>
      </span>
      {children}
    </MenuPrimitive.RadioItem>
  );
}

function DropdownMenuSeparator({ className, ...props }: MenuPrimitive.Separator.Props) {
  return (
    <MenuPrimitive.Separator
      data-slot="pad-menu-separator"
      className={cn("-mx-1 my-1 h-px bg-border", className)}
      {...props}
    />
  );
}

function DropdownMenuShortcut({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="pad-menu-shortcut"
      className={cn(
        "ml-auto text-xs tracking-widest text-muted-foreground group-focus/dropdown-menu-item:text-accent-foreground",
        className,
      )}
      {...props}
    />
  );
}

export {
  DropdownMenu,
  DropdownMenuPortal,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
};
