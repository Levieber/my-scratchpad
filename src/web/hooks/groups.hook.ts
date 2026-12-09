import type { GroupBy, GroupRules } from "@/shared/layouts";
import { useLayoutOption, useLayoutSettings } from "@/web/components/notes/layout-settings";
import type { Note } from "@/web/lib/api";
import { type Column, columnsOf, movable, movedTags, readGroupBy } from "@/web/lib/board";
import { readGroupRules, readRowsBy } from "@/web/lib/groups";
import { retag } from "@/web/lib/retag";
import { session } from "@/web/lib/session";
import { outbox } from "@/web/lib/storage";

/**
 * What a Board and Sections share: `notes` in groups by `options.groupBy`, each group's rules
 * (`options.groups`), a board's rows (`options.rowsBy`), where a note can be moved to and moving
 * it (its tags, through the outbox), and what the Columns picker edits.
 */
export function useGroups(notes: readonly Note[]) {
  const { editable } = useLayoutSettings();
  const [groupBy, setGroupBy] = useLayoutOption("groupBy", readGroupBy);
  const [rules, setRules] = useLayoutOption("groups", readGroupRules);
  const [rowsBy, setRowsBy] = useLayoutOption("rowsBy", readRowsBy);
  // An empty group is somewhere to move a note to; where nothing moves, it says nothing.
  const columns = columnsOf(notes, groupBy).filter((c) => editable || c.notes.length > 0);
  return {
    groupBy,
    rules,
    rowsBy,
    columns,
    targets: editable && movable(groupBy) ? columns : [],
    move: (note: Note, to: Column) =>
      retag(session, outbox, note, movedTags(note.tags, groupBy, to)),
    picker: {
      value: groupBy,
      onChange: (next: GroupBy) => setGroupBy(next),
      rules,
      onRulesChange: (next: Record<string, GroupRules>) =>
        setRules(Object.keys(next).length ? next : null),
      rowsBy,
      onRowsByChange: setRowsBy,
    },
  };
}
