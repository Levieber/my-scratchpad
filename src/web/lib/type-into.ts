// Changing a textarea's text the way typing does, so the browser's undo takes it back: setting
// `value` from code empties the undo stack, with what was typed before it.

/**
 * Makes `el`'s text `next` by replacing the part that differs. False when the browser didn't
 * (the field isn't focused, or there is no `execCommand`): the caller sets the value itself.
 */
export function typeInto(el: HTMLTextAreaElement, next: string): boolean {
  const was = el.value;
  if (was === next) return true;
  if (el.ownerDocument.activeElement !== el) return false;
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
  return el.value === next;
}
