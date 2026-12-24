import { useState } from "react";

import { formTemplate } from "@/modules/blocks/domain/forms";
import { NoteLinkDialog } from "@/web/components/editor/note-link-dialog";
import type { PendingInsert } from "@/web/components/editor/write-links";
import { bodyRef } from "@/web/hooks/focus";
import { insertBlock } from "@/web/lib/block-edit";
import { t } from "@/web/lib/lang";
import type { TextSel } from "@/web/lib/text-edit";

type Edit = (sel: TextSel) => TextSel | null;

/**
 * "Insert a form" in the Write view: the page a form's entries go under is picked (or this note),
 * so its id never has to be typed. `open` asks, and picking writes a starter `pad-form` block at
 * the cursor, where it was when asked.
 */
export function useFormPicker({
  value,
  readOnly,
  apply,
}: {
  value: string;
  readOnly: boolean | undefined;
  apply: (edit: Edit, saved?: PendingInsert | null) => boolean;
}) {
  const [asking, setAsking] = useState<{
    saved: PendingInsert;
    opener: HTMLElement | null;
  } | null>(null);

  const open = () => {
    const el = bodyRef.current;
    const at = el
      ? { start: el.selectionStart, end: el.selectionEnd }
      : { start: value.length, end: value.length };
    setAsking({
      saved: { ...at, openFrom: null },
      opener: document.activeElement instanceof HTMLElement ? document.activeElement : null,
    });
  };

  const insert = (into: string) => {
    const saved = asking?.saved;
    setAsking(null);
    apply((s) => insertBlock(s, formTemplate(into)), saved);
  };

  const dialog = (
    <NoteLinkDialog
      open={asking !== null && !readOnly}
      initialQuery=""
      self={undefined}
      returnFocus={asking?.opener}
      heading={t.write.formPage}
      description={t.write.formPageHint}
      thisNote={{ label: t.write.thisNote, onPick: () => insert("this") }}
      onOpenChange={(next) => !next && setAsking(null)}
      onPick={(note) => insert(note.id)}
    />
  );
  return { open, dialog };
}
