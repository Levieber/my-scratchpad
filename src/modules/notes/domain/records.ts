// Pages of records: a page tagged `kind:records` holds entries (expenses, readings, logs) that stay
// out of everyday lists. One rule here, read by the server for every client.
import { ORIGIN_FILTERS, ORIGIN_PARTS, type OriginQuery } from "@/modules/access/domain/author";
import { hasRole, withRole } from "@/modules/access/domain/roles";

/** Whether `note` is a page of records. */
export const isRecordPage = (note: { tags: readonly string[] }) => hasRole(note.tags, "records");

/**
 * Whether a search is an everyday list (Home, All notes, the `[[` list, the page tree): it names
 * no words, tag, author, origin, page or share. Any of those is a search for something, which finds
 * the records too, as does asking for a page's own notes.
 */
export const isEverydayList = (
  search: OriginQuery & {
    q?: string | undefined;
    author?: string | undefined;
    tags?: readonly string[] | undefined;
    anyTags?: readonly unknown[] | undefined;
    notTags?: readonly string[] | undefined;
    notAuthors?: readonly string[] | undefined;
    under?: string | undefined;
    parent?: string | undefined;
    shared?: boolean | undefined;
  },
) =>
  !search.q?.trim() &&
  !search.author &&
  !ORIGIN_PARTS.some((part) => search[part] || search[ORIGIN_FILTERS[part]]?.length) &&
  !search.tags?.length &&
  !search.anyTags?.length &&
  !search.notTags?.length &&
  !search.notAuthors?.length &&
  search.under === undefined &&
  (search.parent === undefined || search.parent === "none") &&
  !search.shared;

/** `tags` with the record role on or off, every other tag kept as it was. */
export const withRecordRole = (tags: readonly string[], on: boolean) =>
  withRole(tags, "records", on);
