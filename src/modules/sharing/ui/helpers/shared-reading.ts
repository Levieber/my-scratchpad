// What a shared note's page works out from the note itself: whether it needs a title of its own,
// how long it takes to read, and how wide its sheet is. Nothing here is asked of the server.
import { SHARED_FENCE } from "@/modules/blocks/domain/shared-placeholders";
import { inFences } from "@/modules/notes/domain/checklist";
import { sameTitle } from "@/modules/notes/domain/links";
import { deriveTitle } from "@/modules/notes/domain/title";
import type { SharedNote } from "@/shared/domain/domain";

/**
 * Whether the page writes the note's title above its body: not when the body opens with a heading
 * of its own, nor when the title only repeats its first line, as one nobody chose does.
 */
export const needsTitle = ({ title, body }: SharedNote) =>
  title !== "" && !/^\s*# +\S/.test(body) && !(body.trim() && sameTitle(title, deriveTitle(body)));

const WORDS_A_MINUTE = 200;
const PLACEHOLDER = new RegExp(`^\\s*\`\`\`${SHARED_FENCE}\\n[\\s\\S]*?^\\s*\`\`\`\\s*$`, "gm");

export const minutesToRead = (body: string) => {
  const words = body.replace(PLACEHOLDER, "").match(/\S+/g)?.length ?? 0;
  return Math.max(1, Math.ceil(words / WORDS_A_MINUTE));
};

// The row under a table's header, which is what makes the lines around it a table.
const TABLE_RULE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)+\|?\s*$/;

/** Whether the note shows something a column of prose is too narrow for: a view, a table, a chart. */
export function needsRoom(note: SharedNote) {
  if (note.embeds.length || note.histories?.length || note.charts?.length) return true;
  const lines = note.body.split("\n");
  const code = inFences(lines);
  return lines.some((line, i) => !code[i] && TABLE_RULE.test(line));
}
