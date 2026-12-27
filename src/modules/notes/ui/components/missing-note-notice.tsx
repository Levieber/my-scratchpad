import { FileQuestionIcon } from "lucide-react";
import { useEffect, useRef } from "react";

import { useRouterValue } from "@/app/ui/hooks/route.hook";
import { missingNote } from "@/modules/notes/ui/helpers/missing-note";
import { Button } from "@/shared/ui/components/controls/button";
import { WarningCard } from "@/shared/ui/components/messages/warning-card";
import { t } from "@/shared/ui/helpers/lang";
import { useStore } from "@/shared/ui/hooks/store.hook";

/**
 * Says the note the address named doesn't exist, until it is dismissed or the person moves on
 * (another note, Back or Forward, another page). No Retry: asking again can't help.
 */
export function MissingNoteNotice() {
  const shown = useStore(missingNote);
  const note = useRouterValue((s) => s.route.note);
  const popSeq = useRouterValue((s) => s.popSeq);
  const seen = useRef({ popSeq, note });

  // Only a change clears it: this mounts after the failed fetch when the note was a cold load,
  // while the address still names the note.
  useEffect(() => {
    const before = seen.current;
    if (before.popSeq !== popSeq || (note && note !== before.note)) missingNote.set(false);
    seen.current = { popSeq, note };
  }, [note, popSeq]);
  // Leaving the notes ends it too, so it isn't waiting on coming back.
  useEffect(() => () => missingNote.set(false), []);

  if (!shown) return null;
  return (
    <WarningCard
      slot="pad-missing-note"
      icon={FileQuestionIcon}
      title={t.shell.missingNoteTitle}
      body={t.shell.missingNoteBody}
      action={
        <Button variant="outline" onClick={() => missingNote.set(false)}>
          {t.shell.dismiss}
        </Button>
      }
    />
  );
}
