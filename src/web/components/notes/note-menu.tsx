import {
  EllipsisIcon,
  ExternalLinkIcon,
  FileTextIcon,
  Link2Icon,
  ListIcon,
  PinIcon,
  PinOffIcon,
  Trash2Icon,
} from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

import { isRecordPage, withRecordRole } from "@/modules/notes/domain/records";
import { isTemplateNote, withTemplateRole } from "@/modules/notes/domain/templates";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuTrigger,
} from "@/web/components/shell/context-menu";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
  RowMenuButton,
} from "@/web/components/shell/menu";
import { removeNote } from "@/web/hooks/editor.hook";
import { useUnsyncedIds } from "@/web/hooks/pending.hook";
import { usePinOf, usePinToggle } from "@/web/hooks/pins.hook";
import { shareNote, useShareOf } from "@/web/hooks/shares.hook";
import type { Note } from "@/web/lib/api";
import { t } from "@/web/lib/lang";
import { retag } from "@/web/lib/retag";
import { hrefOf } from "@/web/lib/routes";
import { session } from "@/web/lib/session";
import { outbox } from "@/web/lib/storage";
import { cn } from "@/web/lib/utils";

function useNoteMenuActions(n: Note) {
  const togglePin = usePinToggle();
  return (action: string) => {
    if (action === "open-new-tab")
      window.open(hrefOf({ page: "notes", note: n.id }), "_blank", "noopener,noreferrer");
    else if (action === "pin") togglePin(n);
    else if (action === "share") shareNote(n);
    else if (action === "records")
      retag(session, outbox, n, withRecordRole(n.tags, !isRecordPage(n)));
    else if (action === "template")
      retag(session, outbox, n, withTemplateRole(n.tags, !isTemplateNote(n)));
    else if (action === "delete") removeNote(n);
  };
}

function NoteMenuItems({
  note: n,
  openInNewTab = false,
  children,
}: {
  note: Note;
  openInNewTab?: boolean;
  children?: ReactNode;
}) {
  const pin = usePinOf()(n.id);
  const template = isTemplateNote(n);
  const shared = useShareOf()(n.id) !== undefined;
  // A link is the server's to make, so a note it hasn't seen yet can't have one.
  const unsynced = useUnsyncedIds().has(n.id);
  return (
    <>
      {openInNewTab && (
        <>
          <MenuItem value="open-new-tab">
            <ExternalLinkIcon />
            {t.notes.openInNewTab}
          </MenuItem>
          <MenuSeparator />
        </>
      )}
      <MenuItem value="pin" disabled={pin.disabled}>
        {pin.pinned ? <PinOffIcon /> : <PinIcon />}
        <span>
          {pin.pinned ? t.notes.unpin : t.notes.pin}
          {pin.disabled && <span className="block text-xs text-muted-foreground">{pin.hint}</span>}
        </span>
      </MenuItem>
      <MenuItem value="share" disabled={unsynced}>
        <Link2Icon />
        {shared ? t.notes.sharedLink : t.notes.shareEllipsis}
      </MenuItem>
      {children}
      <MenuItem value="records">
        <ListIcon />
        <span>
          {isRecordPage(n) ? t.notes.stopRecords : t.notes.makeRecords}
          <span className="block text-xs text-muted-foreground">
            {isRecordPage(n) ? t.notes.stopRecordsHint : t.notes.makeRecordsHint}
          </span>
        </span>
      </MenuItem>
      <MenuItem value="template">
        <FileTextIcon />
        <span>
          {template ? t.notes.stopTemplate : t.notes.makeTemplate}
          <span className="block text-xs text-muted-foreground">
            {template ? t.notes.stopTemplateHint : t.notes.makeTemplateHint}
          </span>
        </span>
      </MenuItem>
      <MenuItem value="delete" destructive>
        <Trash2Icon />
        {t.common.delete}
      </MenuItem>
    </>
  );
}

/**
 * A note's menu: pin, share, make a page of records or a template, delete. Its trigger is always visible, as on a phone; hidden until its
 * `group/row` is hovered only on a wide screen with a mouse (desktop-mouse, index.css).
 */
export function NoteMenu({
  note: n,
  size = "icon",
  followFocus = true,
  className,
  children,
}: {
  note: Note;
  size?: "icon" | "icon-xs";
  /** Keep focus on the trigger when Pin or Move to moves the note to another section. */
  followFocus?: boolean;
  className?: string;
  /** Entries of the layout showing it (a board's "Move to…"), before Delete. */
  children?: ReactNode;
}) {
  const onAction = useNoteMenuActions(n);
  return (
    <Menu onAction={onAction}>
      <MenuTrigger
        {...(followFocus && { focusKey: `note-menu:${n.id}` })}
        render={
          <RowMenuButton
            size={size}
            className={cn(size === "icon" && "desktop-mouse:size-7", className)}
          />
        }
        aria-label={t.notes.optionsFor(n.title)}
      >
        <EllipsisIcon />
      </MenuTrigger>
      <MenuContent align="end" className="w-auto min-w-44">
        <NoteMenuItems note={n}>{children}</NoteMenuItems>
      </MenuContent>
    </Menu>
  );
}

/**
 * Right-click context menu for a note in any editable layout or the workspace rail, sharing
 * `NoteMenu`'s actions and adding "Open in new tab".
 */
export function NoteContextMenu({
  note: n,
  extra,
  render,
  className,
  children,
}: {
  note: Note;
  /** Layout-specific entries (such as Board/Sections' "Move to"), before Delete. */
  extra?: ReactNode;
  render?: ComponentProps<typeof ContextMenuTrigger>["render"];
  className?: string;
  children: ReactNode;
}) {
  const onAction = useNoteMenuActions(n);
  return (
    <ContextMenu onAction={onAction}>
      <ContextMenuTrigger render={render} className={className}>
        {children}
      </ContextMenuTrigger>
      <ContextMenuContent className="w-auto min-w-44">
        <NoteMenuItems note={n} openInNewTab>
          {extra}
        </NoteMenuItems>
      </ContextMenuContent>
    </ContextMenu>
  );
}
