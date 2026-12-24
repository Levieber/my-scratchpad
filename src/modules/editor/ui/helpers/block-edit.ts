// Inserting a whole block of markdown in the Write view.
import type { TextSel } from "@/modules/editor/ui/helpers/text-edit";

/**
 * `block` in place of the selection, on lines of its own with a blank line either side, and the
 * cursor after it.
 */
export function insertBlock({ value, start, end }: TextSel, block: string): TextSel {
  const before = value.slice(0, start);
  const after = value.slice(end);
  const lead =
    before === "" || before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
  const trail =
    after === "" || after.startsWith("\n\n") ? "" : after.startsWith("\n") ? "\n" : "\n\n";
  const text = before + lead + block + trail;
  const at = (before + lead + block).length;
  return { value: text + after, start: at, end: at };
}
