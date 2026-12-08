import {
  BookMarkedIcon,
  EllipsisVerticalIcon,
  HistoryIcon,
  Link2Icon,
  PinIcon,
  PinOffIcon,
  Trash2Icon,
} from "lucide-react";

import { Button } from "@/web/components/shell/button";
import {
  Menu,
  MenuCheckboxItem,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
} from "@/web/components/shell/menu";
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
    <Menu
      onAction={(action) => {
        if (action === "pin" && current) togglePin(current);
        else if (action === "share" && current) shareNote(current);
        else if (action === "delete") removeNote();
      }}
    >
      {/* No tooltip: it is a phone's, where nothing hovers, and its name says what it holds. */}
      <MenuTrigger
        render={<Button variant="ghost" size="icon" className={cn(className)} />}
        aria-label="More actions"
      >
        <EllipsisVerticalIcon />
      </MenuTrigger>
      <MenuContent align="end" className="w-auto min-w-48">
        <MenuCheckboxItem
          value={draft.kind === "reference"}
          onValueChange={(on) => session.edit({ kind: on ? "reference" : "note" })}
        >
          <BookMarkedIcon />
          Reference
        </MenuCheckboxItem>
        <MenuItem value="pin" disabled={pin.disabled}>
          {pin.pinned ? <PinOffIcon /> : <PinIcon />}
          <span>
            {pin.pinned ? "Unpin" : "Pin"}
            {pin.disabled && (
              <span className="block text-xs text-muted-foreground">{pin.hint}</span>
            )}
          </span>
        </MenuItem>
        <MenuItem value="share" disabled={notOnServer}>
          <Link2Icon />
          {shared ? "Shared link…" : "Share…"}
        </MenuItem>
        {/* Unlike Reference, a setting of the note, History opens a screen: the menu goes. */}
        <MenuCheckboxItem
          closeOnClick
          value={showHistory}
          disabled={notOnServer}
          onValueChange={() => void session.toggleHistory()}
        >
          <HistoryIcon />
          History
        </MenuCheckboxItem>
        <MenuSeparator />
        <MenuItem value="delete" destructive>
          <Trash2Icon />
          Delete
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}
