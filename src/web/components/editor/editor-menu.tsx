import {
  BookMarkedIcon,
  EllipsisVerticalIcon,
  HistoryIcon,
  Link2Icon,
  PinIcon,
  PinOffIcon,
  Trash2Icon,
} from "lucide-react";

import { Button } from "@/web/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/web/components/ui/dropdown-menu";
import { removeNote, useEditor } from "@/web/hooks/editor.hook";
import { useUnsyncedIds } from "@/web/hooks/pending.hook";
import { usePinOf, usePinToggle } from "@/web/hooks/pins.hook";
import { shareNote, useShareOf } from "@/web/hooks/shares.hook";
import { session } from "@/web/lib/session";
import { cn } from "@/web/lib/utils";

/**
 * The editor's actions on a phone, in one menu: there the title gets the row, which the toolbar's
 * buttons would split in two at 390 px and couldn't fit at all at 320. The same actions, with the
 * same rules, as the toolbar shows on a wide screen (editor-toolbar.tsx).
 */
export function EditorMenu({ className }: { className?: string }) {
  const { draft, current, showHistory } = useEditor();
  const pin = usePinOf()(current?.id);
  const togglePin = usePinToggle();
  const shared = useShareOf()(current?.id) !== undefined;
  // History, pins and links live on the server, so a note it hasn't seen yet has none of them.
  const unsyncedIds = useUnsyncedIds();
  const notOnServer = !current || unsyncedIds.has(current.id);

  return (
    <DropdownMenu>
      {/* No tooltip: it is a phone's, where nothing hovers, and its name says what it holds. */}
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon" className={cn(className)} />}
        aria-label="More actions"
      >
        <EllipsisVerticalIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto min-w-48">
        <DropdownMenuCheckboxItem
          checked={draft.kind === "reference"}
          onCheckedChange={(on) => session.edit({ kind: on ? "reference" : "note" })}
        >
          <BookMarkedIcon />
          Reference
        </DropdownMenuCheckboxItem>
        <DropdownMenuItem disabled={pin.disabled} onClick={() => current && togglePin(current)}>
          {pin.pinned ? <PinOffIcon /> : <PinIcon />}
          <span>
            {pin.pinned ? "Unpin" : "Pin"}
            {pin.disabled && (
              <span className="block text-xs text-muted-foreground">{pin.hint}</span>
            )}
          </span>
        </DropdownMenuItem>
        <DropdownMenuItem disabled={notOnServer} onClick={() => current && shareNote(current)}>
          <Link2Icon />
          {shared ? "Shared link…" : "Share…"}
        </DropdownMenuItem>
        {/* Unlike Reference, a setting of the note, History opens a screen: the menu goes. */}
        <DropdownMenuCheckboxItem
          closeOnClick
          checked={showHistory}
          disabled={notOnServer}
          onCheckedChange={() => void session.toggleHistory()}
        >
          <HistoryIcon />
          History
        </DropdownMenuCheckboxItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={() => removeNote()}>
          <Trash2Icon />
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
