// The notes a search finds once the outbox is sent: what the server answered, and what waits here
// and this device can tell that it matches. What it can't tell is left out until the server says.
import { ORIGIN_FILTERS, ORIGIN_PARTS } from "@/modules/access/domain/author";
import { SPACE_TAG } from "@/modules/notes/domain/spaces";
import { fieldsOf, type Pending } from "@/modules/offline/ui/helpers/outbox";
import { localNote, withPending, withSettled } from "@/modules/offline/ui/helpers/pending";
import { isSent } from "@/modules/offline/ui/helpers/send-order";
import type { Outcome } from "@/modules/offline/ui/helpers/sync";
import { normTags } from "@/modules/properties/domain/tags";
import { finds } from "@/modules/search/domain/finds";
import { parseQuery } from "@/modules/search/domain/query";
import { orderNotes, readNoteSort } from "@/modules/views/domain/sorting";
import type { Note } from "@/shared/domain/domain";

export type Search = {
  q: string;
  space?: string | null;
  records?: boolean;
  /** The order the server gave the list in, as its text; the latest first without one. */
  sort?: string | undefined;
  /** How many notes the list was asked for: one that has as many may go on. */
  limit?: number | undefined;
  /** The day relative conditions count from. */
  today: string;
  /** A note as this device read it, by id. */
  read: (id: string) => Note | undefined;
};

type Save = Extract<Pending, { op: "save" }>;

// A loop is refused by the server; this only stops a walk through data that predates that.
const DEEPEST = 64;

/** The note an edit makes, as the server will hold it; what the edit doesn't say is as it was read. */
function sentNote({ id, fields }: Save, known: Note | undefined): Note {
  const made = localNote(id, { ...fields, tags: normTags(fields.tags) });
  if (!known) return made;
  const { title, body, tags, progress, updated_at } = made;
  const parent_id = fields.parent_id === undefined ? known.parent_id : made.parent_id;
  return { ...known, title, body, tags, progress, updated_at, parent_id };
}

/** The pages above `note`, the nearest first, by what waits and what was read; undefined when one isn't known. */
function pagesAbove(
  note: Note,
  waiting: ReadonlyMap<string, Pending>,
  read: Search["read"],
): Note[] | undefined {
  const above: Note[] = [];
  for (let at = note.parent_id; at && above.length < DEEPEST;) {
    const p = waiting.get(at);
    // What is under a page in the trash reads as at the top.
    if (p?.op === "delete") break;
    const page = p ? sentNote(p, read(at)) : read(at);
    if (!page) return undefined;
    above.push(page);
    at = page.parent_id;
  }
  return above;
}

/** Whether `q` asks who wrote a note or from where, which an edit alone doesn't say. */
const asksOrigin = (q: string) => {
  const query = parseQuery(q);
  return Boolean(
    query.author ||
    query.notAuthors ||
    ORIGIN_PARTS.some((part) => query[part] || query[ORIGIN_FILTERS[part]]),
  );
};

/** `note` as a search shows it, or null unless this device can tell that the search finds it. */
function foundNote(
  note: Note,
  pending: readonly Pending[],
  { q, space, records, today, read }: Search,
): Note | null {
  const above = pagesAbove(note, new Map(pending.map((p) => [p.id, p])), read);
  if (!finds(q, note, { space: space ?? null, records: records ?? false, today, above }))
    return null;
  // Not knowing the pages above, its Space is the one the server said.
  if (!above) return note;
  const spaceOf = [note, ...above].find((page) => page.tags.includes(SPACE_TAG));
  return { ...note, space_id: spaceOf?.id ?? null };
}

/**
 * `found` in its place among `notes`: on top, as the latest, or where the list's order puts it. One
 * that comes after the last of a list that goes on (`more`) is left for the page it is in.
 */
function placed(notes: Note[], found: Note, sort: string | undefined, more: boolean): Note[] {
  if (!sort) return [found, ...notes];
  const by = readNoteSort(sort);
  const at = by ? notes.findIndex((n) => orderNotes([found, n], by)[0] === found) : -1;
  if (at >= 0) return notes.toSpliced(at, 0, found);
  return more ? notes : [...notes, found];
}

/** Whether what the server answered may go on, which what waits here changes nothing of. */
const goesOn = (answered: readonly Note[], { limit }: Search) =>
  limit !== undefined && answered.length >= limit;

/** The list a search answered, as it will be once the outbox is sent: what it finds of that in its place. */
export function withFound(notes: Note[], pending: readonly Pending[], search: Search): Note[] {
  const listed = new Set(notes.map((n) => n.id));
  const fresh = pending.filter(isSent).flatMap((p) => {
    if (p.op === "delete" || listed.has(p.id)) return [];
    const known = search.read(p.id);
    if (p.base && !known && asksOrigin(search.q)) return [];
    const found = foundNote(sentNote(p, known), pending, search);
    return found ? [found] : [];
  });
  const shown = withPending(notes, pending, false);
  const more = goesOn(notes, search);
  return fresh.reduce((list, found) => placed(list, found, search.sort, more), shown);
}

/**
 * The pages a search for `in:` offers: those the server has, and the notes that what waits here puts
 * a note under, which are pages once it is sent.
 */
export function withPagesMade(pages: Note[], pending: readonly Pending[], search: Search): Note[] {
  const listed = new Set(pages.map((n) => n.id));
  const sent = pending.filter(isSent);
  const parents = new Set(sent.flatMap((p) => (p.op === "save" && p.fields.parent_id) || []));
  const made = [...parents].flatMap((id) => {
    const p = pending.find((each) => each.id === id);
    if (p && !isSent(p)) return [];
    if (listed.has(id) || p?.op === "delete") return [];
    const known = search.read(id);
    const page = p ? sentNote(p, known) : known;
    const found = page && foundNote(page, pending, search);
    return found ? [{ ...found, subpages: Math.max(1, found.subpages) }] : [];
  });
  return [...made, ...withPending(pages, pending, false)];
}

/** A search's list once `outcome` landed: the note it wrote is in when the search finds it. */
export function settledSearch(notes: Note[], outcome: Outcome, search: Search): Note[] {
  const everything = !search.q && !search.space;
  const settled = withSettled(notes, outcome, everything);
  const { note } = outcome;
  if (everything || !note || settled.some((n) => n.id === note.id)) return settled;
  return foundNote(note, [], search)
    ? placed(settled, note, search.sort, goesOn(notes, search))
    : settled;
}

/** What was sent, as it landed: under the id and with the text the server gave it. */
export const asLanded = ({ sent, note }: Outcome): Pending[] =>
  sent.op === "save" && note
    ? [{ ...sent, id: note.id, fields: { ...sent.fields, ...fieldsOf(note) } }]
    : [];
