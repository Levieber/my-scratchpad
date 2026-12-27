// The activity log's words, apart from the rest so the PWA can take these alone.
import type { ActivityAction, RevertReason } from "@/modules/activity/domain/activity";

const verbs: Record<ActivityAction, [verb: string, how?: string]> = {
  "note.create": ["Created"],
  "note.import": ["Imported"],
  "note.edit": ["Edited"],
  "note.delete": ["Deleted"],
  "note.restore": ["Restored"],
  "note.purge": ["Deleted", "for good"],
  "note.share": ["Shared"],
  "note.unshare": ["Stopped sharing"],
  "note.pin": ["Pinned"],
  "note.unpin": ["Unpinned"],
  "view.create": ["Created the view"],
  "view.update": ["Changed the view"],
  "view.delete": ["Deleted the view"],
  "view.restore": ["Restored the view"],
  "view.purge": ["Deleted the view", "for good"],
};

export const activity = {
  verbs,
  moved: "Moved",
  renewed: "Renewed the link of",
  readdressed: "Turned on link previews for",
  untitled: "Untitled",
  aNote: "a note",
  nameGone: "(its name is gone)",
  numbered: (name: string, i: number, of: number) => `${name} (${i} of ${of})`,
  fields: { page: "page", name: "name", search: "search", layout: "layout" },
  top: "the top",
  pageDeleted: "a page deleted since",
  none: "none",
  /** Why a change wasn't undone, as a person reads it. */
  reasons: {
    changedSince: "It was changed again since: undo this one by hand",
    deletedForGood:
      "It was deleted for good, which can't be reverted: only a backup still has it (“Back up and restore”, in Docs)",
    inTrash: "It is in the trash: restore it first",
    noEarlierVersion: "The scratchpad has no version from before this change",
    linkExposed: "Hosts may have logged the link since: renew it to make it private",
    linkGone: "The link that brought it in is gone: share this one by hand",
    pageGone: "The page it was under is gone, or is under it now",
    pinLimit: "Every pin is taken: unpin a note first",
    nameTaken: "Another view has its name now",
  } satisfies Record<RevertReason, string>,
};
