import {
  BookMarkedIcon,
  HistoryIcon,
  Link2Icon,
  PinIcon,
  PinOffIcon,
  Trash2Icon,
} from "lucide-react";

import {
  Menu,
  MenuCheckboxItem,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MoreActionsTrigger,
} from "@/web/components/shell/menu";
import { removeNote, useEditor } from "@/web/hooks/editor.hook";
import { useUnsyncedIds } from "@/web/hooks/pending.hook";
import { usePinOf, usePinToggle } from "@/web/hooks/pins.hook";
import { shareNote, useShareOf } from "@/web/hooks/shares.hook";
import { draftIsReference, referenceTags } from "@/web/lib/draft";
import { session } from "@/web/lib/session";

/**
 * The editor's actions on a phone, in one menu: there the title gets the row, which the toolbar's
 * buttons would split in two at 390 px and couldn't fit at all at 320. The same actions, with the
 * same rules, as the toolbar shows on a wide screen (editor-toolbar.tsx).
 */
export function EditorMenu({ className }: { className?: string }) {
  const { draft, current } = useEditor();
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
        else if (action === "history") void session.toggleHistory();
        else if (action === "delete") removeNote();
      }}
    >
      <MoreActionsTrigger className={className} />
      <MenuContent align="end" className="w-auto min-w-48">
        <MenuCheckboxItem
          value={draftIsReference(draft)}
          onValueChange={(on) => session.edit({ tags: referenceTags(draft, on) })}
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
        {/* History opens a page of its own: a navigation item, not a toggle. */}
        <MenuItem value="history" disabled={notOnServer}>
          <HistoryIcon />
          History
        </MenuItem>
        <MenuSeparator />
        <MenuItem value="delete" destructive>
          <Trash2Icon />
          Delete
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}
