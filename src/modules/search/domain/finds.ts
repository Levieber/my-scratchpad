// What a search finds, for a client that holds a note the server doesn't have yet. The server runs
// the search itself (notes/storage/note-search.ts); a law compares the two.
import { authorNames, ORIGIN_FILTERS, ORIGIN_PARTS } from "@/modules/access/domain/author";
import { sameTitle } from "@/modules/notes/domain/links";
import { isEverydayList, isRecordPage } from "@/modules/notes/domain/records";
import { SPACE_TAG } from "@/modules/notes/domain/spaces";
import { matcherOf, parseCondition } from "@/modules/properties/domain/properties";
import type { Note } from "@/shared/domain/domain";

import { parseQuery } from "./query";

type Page = Pick<Note, "id" | "title" | "tags">;

export type Finding = {
  /** A Space's id, or `none`; every Space without one. */
  space?: string | null;
  /** Whether an everyday list takes in the entries of record pages. */
  records?: boolean;
  /** The day relative conditions count from. */
  today: string;
  /** The pages above the note, the nearest first; undefined when they aren't all known. */
  above: readonly Page[] | undefined;
};

const MARKS = /[\u0300-\u036f]/g;

/** The words of a text as the index splits them: letters and digits, without case or accents. */
const wordsOf = (text: string) =>
  text
    .normalize("NFD")
    .replace(MARKS, "")
    .toLowerCase()
    .match(/[\p{L}\p{N}\p{Co}]+/gu) ?? [];

/** Whether `phrase` is in `words`, in a row; the last one may go on, when `open`. */
const holds = (words: readonly string[], phrase: readonly string[], open: boolean) =>
  words.some((_, at) =>
    phrase.every((word, i) => {
      const found = words[at + i];
      return open && i === phrase.length - 1 ? found?.startsWith(word) : found === word;
    }),
  );

/** Each word typed is a phrase (`well-known` is two words in a row), and the last may go on. */
function hasText({ title, body, tags }: Pick<Note, "title" | "body" | "tags">, text: string) {
  const phrases = text.trim().split(/\s+/).map(wordsOf);
  if (!phrases.some((phrase) => phrase.length)) return false;
  const columns = [title, body, JSON.stringify(tags)].map(wordsOf);
  return phrases.every(
    (phrase, i) =>
      !phrase.length || columns.some((words) => holds(words, phrase, i === phrases.length - 1)),
  );
}

const byAuthor = (note: Note, author: string) =>
  author === "agent"
    ? note.author !== "human"
    : authorNames(author).includes(note.author.toLowerCase());

function carries(tags: readonly string[], pattern: string, today: string) {
  const condition = parseCondition(pattern);
  if (condition) return tags.some(matcherOf(condition, today));
  return pattern.endsWith("*")
    ? tags.some((tag) => tag.startsWith(pattern.slice(0, -1)))
    : tags.includes(pattern);
}

/**
 * Whether the search `q` finds `note`, its tags as they are stored; undefined when that depends on
 * pages above it that aren't known here.
 */
export function finds(
  q: string,
  note: Note,
  { space, records = false, today, above }: Finding,
): boolean | undefined {
  const query = parseQuery(q);
  const { text, author, tags, in: under, anyTags = [], notTags = [], notAuthors = [] } = query;
  const itself =
    (!text || hasText(note, text)) &&
    (!author || byAuthor(note, author)) &&
    !notAuthors.some((name) => byAuthor(note, name)) &&
    ORIGIN_PARTS.every((part) => {
      const from = note[part]?.toLowerCase();
      const wanted = query[part];
      return (!wanted || from === wanted) && !query[ORIGIN_FILTERS[part]]?.some((v) => from === v);
    }) &&
    tags.every((tag) => note.tags.includes(tag)) &&
    anyTags.every((group) => group.some((pattern) => carries(note.tags, pattern, today))) &&
    !notTags.some((pattern) => carries(note.tags, pattern, today));
  if (!itself) return false;
  const noRecords = !records && isEverydayList({ ...query, q: text, under });
  if (!space && under === undefined && !noRecords) return true;
  if (!above) return undefined;
  if (noRecords && above.some(isRecordPage)) return false;
  const spaceOf = [note, ...above].find((page) => page.tags.includes(SPACE_TAG))?.id ?? "none";
  if (space && spaceOf !== space) return false;
  if (under === undefined || above.some((page) => page.id === under)) return true;
  // Another note may have the title too, and only the latest of them is the one named.
  return above.some((page) => sameTitle(page.title, under)) ? undefined : false;
}
