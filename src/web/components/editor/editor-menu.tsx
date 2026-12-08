import {
  Menu,
  MenuCheckboxItem,
  MenuContent,
  MenuItem,
  MenuItemIcon,
  MenuItemIndicator,
  MenuSeparator,
  MenuTrigger,
} from "@ui-sdk/react/menu";
import {
  BookMarkedIcon,
  CheckIcon,
  EllipsisVerticalIcon,
  HistoryIcon,
  Link2Icon,
  PinIcon,
  PinOffIcon,
  Trash2Icon,
} from "lucide-react";

import { buttonVariants } from "@/web/components/ui/button";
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
        aria-label="More actions"
        className={cn(buttonVariants({ variant: "ghost", size: "icon" }), className)}
      >
        <EllipsisVerticalIcon />
      </MenuTrigger>
      <MenuContent align="end" className="min-w-48">
        <MenuCheckboxItem
          value="reference"
          checked={draft.kind === "reference"}
          onCheckedChange={(on) => session.edit({ kind: on ? "reference" : "note" })}
        >
          <MenuItemIcon>
            <BookMarkedIcon />
          </MenuItemIcon>
          Reference
          <MenuItemIndicator>
            <CheckIcon aria-hidden="true" />
          </MenuItemIndicator>
        </MenuCheckboxItem>
        <MenuItem value="pin" disabled={pin.disabled} label={pin.pinned ? "Unpin" : "Pin"}>
          <MenuItemIcon>{pin.pinned ? <PinOffIcon /> : <PinIcon />}</MenuItemIcon>
          <span>
            {pin.pinned ? "Unpin" : "Pin"}
            {pin.disabled && (
              <span className="block text-xs text-muted-foreground">{pin.hint}</span>
            )}
          </span>
        </MenuItem>
        <MenuItem value="share" disabled={notOnServer}>
          <MenuItemIcon>
            <Link2Icon />
          </MenuItemIcon>
          {shared ? "Shared link…" : "Share…"}
        </MenuItem>
        {/* Unlike Reference, a setting of the note, History opens a screen: the menu goes. */}
        <MenuCheckboxItem
          value="history"
          closeOnSelect
          checked={showHistory}
          disabled={notOnServer}
          onCheckedChange={() => void session.toggleHistory()}
        >
          <MenuItemIcon>
            <HistoryIcon />
          </MenuItemIcon>
          History
          <MenuItemIndicator>
            <CheckIcon aria-hidden="true" />
          </MenuItemIndicator>
        </MenuCheckboxItem>
        <MenuSeparator />
        <MenuItem value="delete" destructive>
          <MenuItemIcon>
            <Trash2Icon />
          </MenuItemIcon>
          Delete
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}
