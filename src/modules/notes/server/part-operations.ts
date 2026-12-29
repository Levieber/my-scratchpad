// The two reads of a long note in parts: what each takes, answers and refuses.
import { described, operation } from "@/modules/docs/server/api/operation";
import { idParam } from "@/modules/docs/server/api/parts";
import { MAX_OUTLINE_SECTIONS, NoteOutline, NotePart } from "@/modules/notes/domain/parts";

const NO_NOTE = "No note has this id (noteNotFound)";

export const readOutline = operation({
  id: "getNoteOutline",
  summary: "A note's sections in place of its text, to choose what to read of a long one",
  description: `Each heading that the Read view shows, but for one inside a list or a quote, has a \`name\` that no other section of the note has: its text, or when that repeats, with the headings it is under or a number (\`May > Tasks\`, \`Tasks (2)\`). A section goes from its heading to the next one of its level or above, so it holds the deeper ones. Text before the first heading is in no section: read it by its lines. At most ${MAX_OUTLINE_SECTIONS} are listed, the deepest left out first and then the last, and \`left_out\` says how many more there are; they are read by their lines too. Lines are counted from 1, and characters in UTF-16 units.`,
  gives: { status: 200, what: "The note without its text, and its sections", as: NoteOutline },
  refuses: { 404: NO_NOTE },
});

const number = { type: "integer", minimum: 1 };

export const readPart = operation({
  id: "getNotePart",
  summary: "One section of a note, or a range of its lines, as it was written",
  description:
    "The whole note without `section` or `lines`. The text comes in `part`, never in `body`, since saving a part as the note's body loses the rest: change it with `POST /api/notes/{id}/replace`. With `max_chars`, a longer part is cut, after a line where it can be, and `left_out` says how much is missing and the `from_char` that goes on: ask again for the same part with it, and check that `updated_at` is the same.",
  parameters: [
    {
      name: "section",
      in: "query",
      schema: { type: "string", minLength: 1 },
      description:
        "A section's `name` in the outline, in any case, or as much of its path as only it has",
    },
    {
      name: "lines",
      in: "query",
      schema: { type: "string", pattern: "^\\d+(-\\d*)?$" },
      description: "One line (`12`), a range with both ends (`12-40`), or `12-` to the end",
    },
    {
      name: "from_char",
      in: "query",
      schema: { ...number, default: 1 },
      description: "Where in that part to start, counted from 1",
    },
    {
      name: "max_chars",
      in: "query",
      schema: number,
      description: "The most characters to answer; all of the part without it",
    },
  ],
  gives: { status: 200, what: "The part, and where in the note it is", as: NotePart },
  refuses: {
    400: "Both a section and lines, lines or a character past the end, or a parameter that can't be read (invalidParam)",
    404: "No note has this id, or no one section of it has this name (noteNotFound, sectionNotFound)",
  },
});

export const partPaths = {
  "/api/notes/{id}/outline": { parameters: [idParam], ...described({ get: readOutline }) },
  "/api/notes/{id}/part": { parameters: [idParam], ...described({ get: readPart }) },
};
