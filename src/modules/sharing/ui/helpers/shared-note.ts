import { answerOf, Offline, params } from "@/app/ui/helpers/api";
import { timeZone } from "@/app/ui/helpers/time-zone";
import type { Listed } from "@/app/ui/hooks/listed.hook";
import type { NoteFiles, ReadFile } from "@/modules/files/ui/helpers/note-files";
import { noteLinks } from "@/modules/notes/domain/links";
// A shared note as its page reads and shows it: where each link leads, whether anything is left out, and
// its embedded views' notes as the layouts take them.
import type { SharedListedNote, SharedNote } from "@/shared/domain/domain";
import { LINK_HEADER } from "@/shared/domain/pages";

/**
 * A shared note, as anyone holding its link reads it: no token, no author, nothing to report
 * about the connection, since the page that asks shows no app (sharing/ui/components/shared-page.tsx).
 */
export async function sharedNote(shareToken: string): Promise<SharedNote> {
  let res: Response;
  try {
    // The reader's time zone, for a view that shows what is due today.
    const query = params({ tz: timeZone() });
    res = await fetch(`/api/shared/note?${query}`, { headers: { [LINK_HEADER]: shareToken } });
  } catch {
    throw new Offline();
  }
  return (await answerOf(res)) as SharedNote;
}

/** A file the note shows, read with the same secret: its address alone would be refused. */
export async function sharedFile(shareToken: string, id: string): Promise<Blob> {
  let res: Response;
  try {
    res = await fetch(`/api/shared/files/${id}`, { headers: { [LINK_HEADER]: shareToken } });
    if (res.ok) return await res.blob();
  } catch {
    throw new Offline();
  }
  return (await answerOf(res)) as never;
}

/** What the page knows of the note's files. */
export const sharedFiles = (note: SharedNote, read: ReadFile): NoteFiles => ({
  find: (id) => note.files.find((file) => file.id === id),
  known: true,
  upload: () => undefined,
  tryAgain: () => {},
  read,
});

/** The page each `[[target]]` leads to; a target that isn't here leads nowhere. */
export const linkPaths = (note: SharedNote) =>
  new Map(note.links.map((l) => [l.target, l.path] as const));

/**
 * Whether the page leaves something out that its owner could share: a link that leads nowhere, or
 * an embedded view showing no note. A view that shows some notes says nothing of the others, so
 * it doesn't count: the page never tells how many there were.
 */
export function leavesOut(note: SharedNote) {
  const paths = linkPaths(note);
  return (
    noteLinks(note.body).some((l) => !paths.has(l.target)) ||
    note.embeds.some((e) => e.notes.length === 0)
  );
}

/**
 * What a shared note's embedded view shows, as the layouts take it: its notes as notes, each known
 * by its page (`id`), with no author or place, and nothing more to load.
 */
export const sharedListed = (notes: readonly SharedListedNote[]): Listed => ({
  top: [],
  rest: notes.map(({ path, ...n }) => ({
    ...n,
    id: path,
    author: "",
    client: null,
    caller: null,
    model: null,
    created_at: n.updated_at,
    parent_id: null,
    subpages: 0,
    space_id: null,
  })),
  searching: true,
  canLoadMore: false,
  loadMore: () => {},
  answered: true,
  loading: false,
  stale: false,
  currentId: undefined,
});
