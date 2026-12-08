import {
  ArrowLeftIcon,
  Link2Icon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  PinIcon,
  Trash2Icon,
} from "lucide-react";

import { EditorMenu } from "@/web/components/editor/editor-menu";
import { Button } from "@/web/components/shell/button";
import { DisclosureButton } from "@/web/components/shell/disclosure-button";
import { Hint } from "@/web/components/shell/hint";
import { IconButton } from "@/web/components/shell/icon-button";
import { Input } from "@/web/components/shell/text-input";
import { Toggle } from "@/web/components/shell/toggle";
import { removeNote, useEditor } from "@/web/hooks/editor.hook";
import { useUnsyncedIds } from "@/web/hooks/pending.hook";
import { usePinOf, usePinToggle } from "@/web/hooks/pins.hook";
import { shareNote, useShareOf } from "@/web/hooks/shares.hook";
import { session } from "@/web/lib/session";
import { cn } from "@/web/lib/utils";

/**
 * The editor's top row: back, the list, the title, and what can be done to the note: as buttons on
 * a wide screen, in one menu on a phone (editor-menu.tsx), so the title keeps the row.
 */
export function EditorToolbar({
  listHidden,
  onToggleList,
}: {
  listHidden: boolean;
  onToggleList: () => void;
}) {
  const { draft, current, showHistory } = useEditor();
  const pin = usePinOf()(current?.id);
  const togglePin = usePinToggle();
  // History and pins live on the server, so a note it hasn't seen yet has neither.
  const unsyncedIds = useUnsyncedIds();
  const unsynced = current ? unsyncedIds.has(current.id) : false;
  const noHistory = !current || unsynced;
  const shared = useShareOf()(current?.id) !== undefined;

  return (
    <header className="flex flex-wrap items-center gap-1">
      <IconButton label="Back to list" onClick={session.close}>
        <ArrowLeftIcon />
      </IconButton>
      <Hint label={listHidden ? "Show note list" : "Hide note list"}>
        <DisclosureButton
          className="max-wide:hidden"
          aria-label={listHidden ? "Show note list" : "Hide note list"}
          aria-expanded={!listHidden}
          onClick={onToggleList}
        >
          {listHidden ? <PanelLeftOpenIcon /> : <PanelLeftCloseIcon />}
        </DisclosureButton>
      </Hint>
      <Input
        className="h-auto flex-[1_1_8rem] border-transparent bg-transparent pl-1 text-xl font-bold shadow-none dark:bg-transparent"
        aria-label="Title"
        placeholder="Title"
        value={draft.title}
        onValueChange={(title) => session.edit({ title })}
      />
      <Hint label="Reference: reusable rules to check work against (practices, checklists)">
        <Toggle
          className="text-caption max-wide:hidden"
          value={draft.kind === "reference"}
          onValueChange={(on) => session.edit({ kind: on ? "reference" : "note" })}
        >
          Reference
        </Toggle>
      </Hint>
      <Hint label={pin.hint} disabled={pin.disabled}>
        <Toggle
          className="max-wide:hidden"
          // One name, pressed or not: a toggle's state is aria-pressed, not a new name.
          aria-label="Pin"
          value={pin.pinned}
          disabled={pin.disabled}
          onValueChange={() => current && togglePin(current)}
        >
          <PinIcon />
        </Toggle>
      </Hint>
      <Hint
        label={
          unsynced
            ? "A link can be made once the note has synced"
            : shared
              ? "Shared: anyone with the link can read it"
              : "Share a read-only link"
        }
        disabled={noHistory}
      >
        <Button
          variant="ghost"
          size={shared ? "default" : "icon"}
          className={cn("max-wide:hidden", shared && "gap-1 px-2 text-caption")}
          aria-label={shared ? "Shared link" : "Share"}
          disabled={noHistory}
          onClick={() => current && shareNote(current)}
        >
          <Link2Icon />
          {shared && "Shared"}
        </Button>
      </Hint>
      <Hint
        label={unsynced ? "History starts once the note has synced" : "What changed, and when"}
        disabled={noHistory}
      >
        <Toggle
          className="text-caption max-wide:hidden"
          value={showHistory}
          disabled={noHistory}
          onValueChange={() => void session.toggleHistory()}
        >
          History
        </Toggle>
      </Hint>
      <IconButton
        label="Delete"
        destructive
        className="max-wide:hidden"
        onClick={() => removeNote()}
      >
        <Trash2Icon />
      </IconButton>
      <EditorMenu className="wide:hidden" />
    </header>
  );
}
