import { EllipsisVerticalIcon } from "lucide-react";
import { type ComponentProps, createContext, use } from "react";

import { Button, type ButtonProps } from "@/shared/ui/components/controls/button";
import { t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/shared/ui/primitives/dropdown-menu";

/** Shared action dispatcher context used by both `Menu` and `ContextMenu`. */
export const MenuAction = createContext<((value: string) => void) | undefined>(undefined);

export type MenuProps = Omit<ComponentProps<typeof DropdownMenu>, "onOpenChange"> & {
  onOpenChange?: ((open: boolean) => void) | undefined;
  /** Runs with the chosen `MenuItem`'s `value`. */
  onAction?: ((value: string) => void) | undefined;
};

/**
 * A menu whose items carry values and dispatch through one `onAction(value)` handler.
 * Wraps Base UI's per-item handlers, focus-following triggers, and held-key replay.
 */
export function Menu({ onAction, onOpenChange, children, ...props }: MenuProps) {
  return (
    <MenuAction value={onAction}>
      <DropdownMenu
        onOpenChange={onOpenChange ? (open) => onOpenChange(open) : undefined}
        {...props}
      >
        {children}
      </DropdownMenu>
    </MenuAction>
  );
}

export function MenuTrigger(props: ComponentProps<typeof DropdownMenuTrigger>) {
  return <DropdownMenuTrigger data-slot="pad-menu-trigger" {...props} />;
}

/**
 * The trigger of a phone's overflow menu, "More actions" (⋮). No tooltip: on a phone nothing
 * hovers, and its name says what it holds.
 */
export function MoreActionsTrigger({ className }: { className?: string | undefined }) {
  return (
    <MenuTrigger
      render={<Button variant="ghost" size="icon" className={className} />}
      aria-label={t.shell.moreActions}
    >
      <EllipsisVerticalIcon />
    </MenuTrigger>
  );
}

/**
 * What a row's menu trigger renders (a note's, a saved view's): a quiet icon button, always there
 * on a touch screen, shown on the row's hover, focus or while open with a mouse.
 */
export function RowMenuButton({ className, ...props }: ButtonProps) {
  return (
    <Button
      variant="ghost"
      className={cn(
        "text-muted-foreground desktop-mouse:opacity-0 desktop-mouse:group-hover/row:opacity-100 desktop-mouse:focus-visible:opacity-100 desktop-mouse:data-open:opacity-100",
        className,
      )}
      {...props}
    />
  );
}

export function MenuContent(props: ComponentProps<typeof DropdownMenuContent>) {
  return <DropdownMenuContent data-slot="pad-menu-content" {...props} />;
}

export type MenuItemProps = Omit<ComponentProps<typeof DropdownMenuItem>, "variant" | "onClick"> & {
  value: string;
  destructive?: boolean | undefined;
};

export function MenuItem({ value, destructive = false, ...props }: MenuItemProps) {
  const onAction = use(MenuAction);
  return (
    <DropdownMenuItem
      data-slot="pad-menu-item"
      data-value={value}
      variant={destructive ? "destructive" : "default"}
      onClick={() => onAction?.(value)}
      {...props}
    />
  );
}

export type MenuCheckboxItemProps = Omit<
  ComponentProps<typeof DropdownMenuCheckboxItem>,
  "checked" | "onCheckedChange"
> & {
  value?: boolean | undefined;
  onValueChange?: ((value: boolean) => void) | undefined;
};

export function MenuCheckboxItem({ value, onValueChange, ...props }: MenuCheckboxItemProps) {
  return (
    <DropdownMenuCheckboxItem
      data-slot="pad-menu-checkbox-item"
      checked={value}
      onCheckedChange={onValueChange ? (next) => onValueChange(next) : undefined}
      {...props}
    />
  );
}

export type MenuRadioGroupProps = Omit<
  ComponentProps<typeof DropdownMenuRadioGroup>,
  "onValueChange"
> & {
  onValueChange?: ((value: string) => void) | undefined;
};

export function MenuRadioGroup({ onValueChange, ...props }: MenuRadioGroupProps) {
  return (
    <DropdownMenuRadioGroup
      data-slot="pad-menu-radio-group"
      onValueChange={
        onValueChange
          ? (next) => {
              if (typeof next === "string") onValueChange(next);
            }
          : undefined
      }
      {...props}
    />
  );
}

export function MenuRadioItem(props: ComponentProps<typeof DropdownMenuRadioItem>) {
  return <DropdownMenuRadioItem data-slot="pad-menu-radio-item" {...props} />;
}

export function MenuSub(props: ComponentProps<typeof DropdownMenuSub>) {
  return <DropdownMenuSub {...props} />;
}

export function MenuSubTrigger(props: ComponentProps<typeof DropdownMenuSubTrigger>) {
  return <DropdownMenuSubTrigger data-slot="pad-menu-sub-trigger" {...props} />;
}

export function MenuSubContent(props: ComponentProps<typeof DropdownMenuSubContent>) {
  return <DropdownMenuSubContent data-slot="pad-menu-sub-content" {...props} />;
}

export function MenuSeparator(props: ComponentProps<typeof DropdownMenuSeparator>) {
  return <DropdownMenuSeparator data-slot="pad-menu-separator" {...props} />;
}
