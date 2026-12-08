import { Menu, MenuContent, MenuItem, MenuItemIcon, MenuTrigger } from "@ui-sdk/react/menu";
import { EllipsisIcon, Link2Icon, PinIcon, PinOffIcon, Trash2Icon } from "lucide-react";

import { buttonVariants } from "@/web/components/ui/button";
import { removeNote } from "@/web/hooks/editor.hook";
import { useUnsyncedIds } from "@/web/hooks/pending.hook";
import { usePinOf, usePinToggle } from "@/web/hooks/pins.hook";
import { shareNote, useShareOf } from "@/web/hooks/shares.hook";
import type { Note } from "@/web/lib/api";
import { cn } from "@/web/lib/utils";

/**
 * A note's menu: pin, share, delete. Its trigger is always visible, as on a phone; hidden until its
 * `group/row` is hovered only on a wide screen with a mouse (desktop-mouse, index.css).
 */
export function NoteMenu({
  note: n,
  className,
  children,
}: {
  note: Note;
  className?: string;
  /** Entries of the layout showing it (a board's "Move to…"), before Delete. */
  children?: React.ReactNode;
}) {
  const togglePin = usePinToggle();
  const pin = usePinOf()(n.id);
  const shared = useShareOf()(n.id) !== undefined;
  // A link is the server's to make, so a note it hasn't seen yet can't have one.
  const unsynced = useUnsyncedIds().has(n.id);
  return (
    <Menu
      onAction={(action) => {
        if (action === "pin") togglePin(n);
        else if (action === "share") shareNote(n);
        else if (action === "delete") removeNote(n);
      }}
    >
      <MenuTrigger
        aria-label={`Options for "${n.title}"`}
        className={cn(
          buttonVariants({ variant: "ghost", size: "icon" }),
          "text-muted-foreground desktop-mouse:size-7 desktop-mouse:opacity-0 desktop-mouse:group-hover/row:opacity-100 desktop-mouse:focus-visible:opacity-100 desktop-mouse:data-open:opacity-100",
          className,
        )}
      >
        <EllipsisIcon />
      </MenuTrigger>
      <MenuContent align="end">
        <MenuItem value="pin" disabled={pin.disabled} label={pin.pinned ? "Unpin" : "Pin"}>
          <MenuItemIcon>{pin.pinned ? <PinOffIcon /> : <PinIcon />}</MenuItemIcon>
          <span>
            {pin.pinned ? "Unpin" : "Pin"}
            {pin.disabled && (
              <span className="block text-xs text-muted-foreground">{pin.hint}</span>
            )}
          </span>
        </MenuItem>
        <MenuItem value="share" disabled={unsynced}>
          <MenuItemIcon>
            <Link2Icon />
          </MenuItemIcon>
          {shared ? "Shared link…" : "Share…"}
        </MenuItem>
        {children}
        <MenuItem value="delete" destructive data-agent-confirm={`Delete "${n.title}"`}>
          <MenuItemIcon>
            <Trash2Icon />
          </MenuItemIcon>
          Delete
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}
