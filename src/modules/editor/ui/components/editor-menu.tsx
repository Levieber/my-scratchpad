import { HistoryIcon, Link2Icon, PinIcon, PinOffIcon, Trash2Icon } from "lucide-react";

import { session } from "@/modules/editor/ui/helpers/session";
import { removeNote, useEditor } from "@/modules/editor/ui/hooks/editor.hook";
import { usePinOf, usePinToggle } from "@/modules/notes/ui/hooks/pins.hook";
import { useUnsyncedIds } from "@/modules/offline/ui/hooks/pending.hook";
import { shareNote, useShareOf } from "@/modules/sharing/ui/hooks/shares.hook";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MoreActionsTrigger,
} from "@/shared/ui/components/overlays/menu";
import { t } from "@/shared/ui/helpers/lang";

/**
 * The editor's actions on a phone, in one menu: there the title gets the row, which the toolbar's
 * buttons would split in two at 390 px and couldn't fit at all at 320. The same actions, with the
 * same rules, as the toolbar shows on a wide screen (editor-toolbar.tsx).
 */
export function EditorMenu({ className }: { className?: string }) {
  const { current } = useEditor();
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
        <MenuItem value="pin" disabled={pin.disabled}>
          {pin.pinned ? <PinOffIcon /> : <PinIcon />}
          <span>
            {pin.pinned ? t.notes.unpin : t.notes.pin}
            {pin.disabled && (
              <span className="block text-xs text-muted-foreground">{pin.hint}</span>
            )}
          </span>
        </MenuItem>
        <MenuItem value="share" disabled={notOnServer}>
          <Link2Icon />
          <span>
            {shared ? t.notes.sharedLink : t.notes.shareEllipsis}
            {notOnServer && (
              <span className="block text-xs text-muted-foreground">{t.editor.linkOnceSynced}</span>
            )}
          </span>
        </MenuItem>
        {/* History opens a page of its own: a navigation item, not a toggle. */}
        <MenuItem value="history" disabled={notOnServer}>
          <HistoryIcon />
          <span>
            {t.editor.history}
            {notOnServer && (
              <span className="block text-xs text-muted-foreground">
                {t.editor.historyOnceSynced}
              </span>
            )}
          </span>
        </MenuItem>
        <MenuSeparator />
        <MenuItem value="delete" destructive>
          <Trash2Icon />
          {t.common.delete}
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}
