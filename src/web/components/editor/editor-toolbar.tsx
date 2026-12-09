import { ArrowLeftIcon, Link2Icon, PinIcon, Trash2Icon } from "lucide-react";

import { EditorMenu } from "@/web/components/editor/editor-menu";
import { Breadcrumbs } from "@/web/components/editor/page-links";
import { Button } from "@/web/components/shell/button";
import { Hint } from "@/web/components/shell/hint";
import { IconButton } from "@/web/components/shell/icon-button";
import { Input } from "@/web/components/shell/text-input";
import { Toggle } from "@/web/components/shell/toggle";
import { RailToggle } from "@/web/components/shell/workspace-rail";
import { closeNote, removeNote, useEditor } from "@/web/hooks/editor.hook";
import { useUnsyncedIds } from "@/web/hooks/pending.hook";
import { usePinOf, usePinToggle } from "@/web/hooks/pins.hook";
import { shareNote, useShareOf } from "@/web/hooks/shares.hook";
import { useWide } from "@/web/hooks/wide.hook";
import { draftIsReference, referenceTags } from "@/web/lib/draft";
import { session } from "@/web/lib/session";
import { cn } from "@/web/lib/utils";

/**
 * The editor's top row: back, the rail (hidden for focus on a wide screen), the title, and what
 * can be done to the note: as buttons on a wide screen, in one menu on a phone (editor-menu.tsx),
 * so the title keeps the row.
 */
export function EditorToolbar() {
  const wide = useWide();
  const { draft, current } = useEditor();
  const pin = usePinOf()(current?.id);
  const togglePin = usePinToggle();
  // History and pins live on the server, so a note it hasn't seen yet has neither.
  const unsyncedIds = useUnsyncedIds();
  const unsynced = current ? unsyncedIds.has(current.id) : false;
  const noHistory = !current || unsynced;
  const shared = useShareOf()(current?.id) !== undefined;

  return (
    <header
      data-slot="pad-note-header"
      className="flex aligned-column flex-col gap-1 pt-3.5 pb-2.5 max-wide:pt-2.5 max-wide:pb-2"
    >
      {/* On a phone breadcrumbs take their own compact line so the title keeps the row. */}
      {!wide && <Breadcrumbs note={current} />}
      <div className="flex items-center gap-1">
        {/* Rail toggle first at wide:, in the same spot as PageHeader on every other screen. */}
        {wide && <RailToggle />}
        <IconButton label="Back to list" onClick={closeNote}>
          <ArrowLeftIcon />
        </IconButton>
        <div className="flex min-w-0 flex-1 items-center gap-1 pl-1">
          {wide && <Breadcrumbs note={current} />}
          <Input
            className="h-9 min-w-0 flex-1 border-transparent bg-transparent px-1 text-title font-bold shadow-none max-wide:text-base dark:bg-transparent"
            aria-label="Title"
            placeholder="Title"
            value={draft.title}
            onValueChange={(title) => session.edit({ title })}
          />
        </div>
        <Hint label="Reference: reusable rules to check work against (practices, checklists)">
          <Toggle
            className="text-caption max-wide:hidden"
            value={draftIsReference(draft)}
            onValueChange={(on) => session.edit({ tags: referenceTags(draft, on) })}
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
          <Button
            variant="ghost"
            className="text-caption text-muted-foreground max-wide:hidden"
            disabled={noHistory}
            onClick={() => void session.toggleHistory()}
          >
            History
          </Button>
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
      </div>
    </header>
  );
}
