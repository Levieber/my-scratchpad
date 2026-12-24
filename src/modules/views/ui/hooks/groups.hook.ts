import { useState } from "react";

import type { Note } from "@/app/ui/helpers/api";
import { session } from "@/modules/editor/ui/helpers/session";
import { retag } from "@/modules/notes/ui/helpers/retag";
import { usePinnedIds } from "@/modules/notes/ui/hooks/notes.hook";
import { outbox } from "@/modules/offline/ui/helpers/storage";
import { useLayoutOption, useLayoutSettings } from "@/modules/views/ui/components/layout-settings";
import {
  type Column,
  columnsOf,
  movable,
  movedTags,
  readGroupBy,
} from "@/modules/views/ui/helpers/board";
import {
  groupOf,
  inGroupOrder,
  readGroupRules,
  readRowsBy,
} from "@/modules/views/ui/helpers/groups";
import { t } from "@/shared/ui/helpers/lang";

/**
 * What a Board and Sections share: `notes` in groups by `options.groupBy`, each in the view's
 * sort, then pinned, then the latest change (`inGroupOrder`), under its rules (`options.groups`);
 * a board's rows (`options.rowsBy`); where a note can be moved to and moving it (its tags, through
 * the outbox), which `said` announces.
 */
export function useGroups(notes: readonly Note[]) {
  const { editable, options } = useLayoutSettings();
  const [groupBy] = useLayoutOption("groupBy", readGroupBy);
  const [rules] = useLayoutOption("groups", readGroupRules);
  const [rowsBy] = useLayoutOption("rowsBy", readRowsBy);
  const [said, setSaid] = useState("");
  const ordered = inGroupOrder(notes, options.get("sort"), usePinnedIds(editable));
  const groups = columnsOf(ordered, groupBy)
    // An empty group is somewhere to move a note to; where nothing moves, it says nothing.
    .filter((c) => editable || c.notes.length > 0)
    .map((c) => groupOf(c, rules));
  return {
    groupBy,
    rowsBy,
    groups,
    targets: editable && movable(groupBy) ? groups : [],
    move: (note: Note, to: Column) => {
      retag(session, outbox, note, movedTags(note.tags, groupBy, to));
      setSaid(t.notes.moved(note.title, to.label));
    },
    said,
  };
}
