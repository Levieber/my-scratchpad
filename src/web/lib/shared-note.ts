// A shared note as its page reads and shows it: where each link leads, whether anything is left out, and
// its embedded views' notes as the layouts take them.
import type { SharedListedNote, SharedNote } from "@/shared/domain";
import { readError } from "@/shared/errors";
import { noteLinks } from "@/shared/links";
import type { Listed } from "@/web/hooks/listed.hook";
import { ApiError, Offline, params } from "@/web/lib/api";
import { timeZone } from "@/web/lib/time-zone";

/**
 * A shared note, as anyone holding its link reads it: no token, no author, nothing to report
 * about the connection, since the page that asks shows no app (components/share/shared-page.tsx).
 */
export async function sharedNote(shareToken: string): Promise<SharedNote> {
  let res: Response;
  try {
    // The reader's time zone, for a view that shows what is due today.
    const query = params({ tz: timeZone() });
    res = await fetch(`/api/shared/${encodeURIComponent(shareToken)}?${query}`);
  } catch {
    throw new Offline();
  }
  const data: unknown = await res.json().catch(() => ({}));
  if (!res.ok) {
    const { code, message } = readError(data);
    throw new ApiError(res.status, code, message ?? code ?? res.statusText);
  }
  return data as SharedNote;
}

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
