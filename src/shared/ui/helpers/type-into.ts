// Changing a textarea's text the way typing does, so the browser's undo takes it back: setting
// `value` from code empties the undo stack, with what was typed before it.

/**
 * Makes `el`'s text `next` by replacing the part that differs, where it can: the field focused and
 * the browser with `execCommand`. The caller sets the value either way.
 */
export function typeInto(el: HTMLTextAreaElement, next: string): void {
  const was = el.value;
  if (was === next || el.ownerDocument.activeElement !== el) return;
  const max = Math.min(was.length, next.length);
  let head = 0;
  while (head < max && was[head] === next[head]) head++;
  let tail = 0;
  while (tail < max - head && was.at(-1 - tail) === next.at(-1 - tail)) tail++;
  const insert = next.slice(head, next.length - tail);
  el.setSelectionRange(head, was.length - tail);
  // Deprecated with nothing to replace it: the one way to edit a field that undo knows about.
  // oxlint-disable-next-line typescript/no-deprecated -- see above
  el.ownerDocument.execCommand?.(insert ? "insertText" : "delete", false, insert);
}
