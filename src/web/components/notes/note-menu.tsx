import { EllipsisIcon, Link2Icon, PinIcon, PinOffIcon, Trash2Icon } from "lucide-react";

import { Button } from "@/web/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/web/components/ui/dropdown-menu";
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
    <DropdownMenu>
      <DropdownMenuTrigger
        // Pin and Move to draw the note elsewhere (Pinned, another column): focus follows it.
        focusKey={`note-menu:${n.id}`}
        render={
          <Button
            variant="ghost"
            size="icon"
            className={cn(
              "text-muted-foreground desktop-mouse:size-7 desktop-mouse:opacity-0 desktop-mouse:group-hover/row:opacity-100 desktop-mouse:focus-visible:opacity-100 desktop-mouse:data-popup-open:opacity-100",
              className,
            )}
          />
        }
        aria-label={`Options for "${n.title}"`}
      >
        <EllipsisIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto min-w-44">
        <DropdownMenuItem disabled={pin.disabled} onClick={() => togglePin(n)}>
          {pin.pinned ? <PinOffIcon /> : <PinIcon />}
          <span>
            {pin.pinned ? "Unpin" : "Pin"}
            {pin.disabled && (
              <span className="block text-xs text-muted-foreground">{pin.hint}</span>
            )}
          </span>
        </DropdownMenuItem>
        <DropdownMenuItem disabled={unsynced} onClick={() => shareNote(n)}>
          <Link2Icon />
          {shared ? "Shared link…" : "Share…"}
        </DropdownMenuItem>
        {children}
        <DropdownMenuItem variant="destructive" onClick={() => removeNote(n)}>
          <Trash2Icon />
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
