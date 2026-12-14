import { ArrowRightLeftIcon } from "lucide-react";

import {
  MenuRadioGroup,
  MenuRadioItem,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
} from "@/web/components/shell/menu";
import type { Note } from "@/web/lib/api";
import type { Column } from "@/web/lib/board";
import { t } from "@/web/lib/lang";

/**
 * "Move to" in a note's menu on a Board or in Sections: a submenu of the groups, the one it is in
 * checked, so a keyboard and a finger move it as a drag does. A submenu keeps the note's menu its
 * size however many groups there are.
 */
export function MoveTo({
  note,
  column,
  columns,
  onMove,
}: {
  note: Note;
  column: Column;
  columns: readonly Column[];
  onMove: (note: Note, to: Column) => void;
}) {
  return (
    <MenuSub>
      <MenuSubTrigger>
        <ArrowRightLeftIcon />
        {t.notes.moveTo}
      </MenuSubTrigger>
      <MenuSubContent className="max-h-80 overflow-y-auto">
        <MenuRadioGroup
          value={column.key}
          onValueChange={(key) => {
            const to = columns.find((c) => c.key === key);
            if (to && to !== column) onMove(note, to);
          }}
        >
          {columns.map((c) => (
            <MenuRadioItem key={c.key} value={c.key}>
              {c.label}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuSubContent>
    </MenuSub>
  );
}
