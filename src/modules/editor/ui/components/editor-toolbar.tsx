import { ArrowLeftIcon, HistoryIcon, Link2Icon, PinIcon, Trash2Icon } from "lucide-react";

import { EditorMenu } from "@/modules/editor/ui/components/editor-menu";
import { Breadcrumbs } from "@/modules/editor/ui/components/page-links";
import { session } from "@/modules/editor/ui/helpers/session";
import { closeNote, removeNote, useEditor } from "@/modules/editor/ui/hooks/editor.hook";
import { usePinOf, usePinToggle } from "@/modules/notes/ui/hooks/pins.hook";
import { useUnsyncedIds } from "@/modules/offline/ui/hooks/pending.hook";
import { shareNote, useShareOf } from "@/modules/sharing/ui/hooks/shares.hook";
import { Button } from "@/shared/ui/components/controls/button";
import { IconButton } from "@/shared/ui/components/controls/icon-button";
import { Input } from "@/shared/ui/components/controls/text-input";
import { Toggle } from "@/shared/ui/components/controls/toggle";
import { RailToggle } from "@/shared/ui/components/frame/workspace-rail";
import { Hint } from "@/shared/ui/components/overlays/hint";
import { t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";
import { useWide } from "@/shared/ui/hooks/wide.hook";

/**
 * The editor's header: the pages the note is under, then a row of back, the rail (hidden for focus
 * on a wide screen), the title, and what can be done to the note: as buttons on a wide screen (their
 * icons alone where the rail leaves little room), in one menu on a phone (editor-menu.tsx), so the
 * title keeps the row.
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
      {/* On a line of their own at every width: beside the actions, they would leave the title no room. */}
      <Breadcrumbs note={current} />
      <div className="@container flex items-center gap-1">
        {/* Rail toggle first at wide:, in the same spot as PageHeader on every other screen. */}
        {wide && <RailToggle />}
        <IconButton label={t.editor.backToList} onClick={closeNote}>
          <ArrowLeftIcon />
        </IconButton>
        <Input
          className="ml-1 h-9 min-w-0 flex-1 border-transparent bg-transparent px-1 text-title font-bold text-ellipsis shadow-none max-wide:text-base dark:bg-transparent"
          aria-label={t.common.title}
          placeholder={t.common.title}
          value={draft.title}
          onValueChange={(title) => session.edit({ title })}
        />
        <Hint label={pin.hint} disabled={pin.disabled}>
          <Toggle
            className="max-wide:hidden"
            // One name, pressed or not: a toggle's state is aria-pressed, not a new name.
            aria-label={t.notes.pin}
            value={pin.pinned}
            disabled={pin.disabled}
            onValueChange={() => current && togglePin(current)}
          >
            <PinIcon />
          </Toggle>
        </Hint>
        <Hint
          label={
            unsynced ? t.editor.linkOnceSynced : shared ? t.editor.sharedHint : t.editor.shareHint
          }
          disabled={noHistory}
        >
          <Button
            variant="ghost"
            size={shared ? "default" : "icon"}
            className={cn(
              "max-wide:hidden",
              // Its color says it is shared where the word doesn't fit.
              shared && "gap-1 px-2 text-caption @max-lg:text-primary",
            )}
            aria-label={shared ? t.editor.sharedLink : t.common.share}
            disabled={noHistory}
            onClick={() => current && shareNote(current)}
          >
            <Link2Icon />
            {shared && <span className="@max-lg:hidden">{t.editor.shared}</span>}
          </Button>
        </Hint>
        <Hint
          label={unsynced ? t.editor.historyOnceSynced : t.editor.whatChanged}
          disabled={noHistory}
        >
          <Button
            variant="ghost"
            className="text-caption text-muted-foreground max-wide:hidden"
            disabled={noHistory}
            onClick={() => void session.toggleHistory()}
          >
            <HistoryIcon className="@lg:hidden" />
            <span className="@max-lg:sr-only">{t.editor.history}</span>
          </Button>
        </Hint>
        <IconButton
          label={t.common.delete}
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
