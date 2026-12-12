// Where a character of a textarea is on the screen. A textarea doesn't say, so a hidden copy of
// its text, laid out the same way, is measured in its place.

const COPIED = [
  "box-sizing",
  "border-top-width",
  "border-right-width",
  "border-bottom-width",
  "border-left-width",
  "border-style",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "font-family",
  "font-size",
  "font-style",
  "font-weight",
  "font-variant",
  "letter-spacing",
  "word-spacing",
  "line-height",
  "text-indent",
  "text-transform",
  "tab-size",
  "white-space",
  "word-break",
  "overflow-wrap",
];

/**
 * The line box of the character at `index`, in the viewport. A line scrolled out of the textarea
 * is reported at the edge it left by, so what hangs from it stays by the text.
 */
export function caretRect(el: HTMLTextAreaElement, index: number, scrollTop: number): DOMRect {
  const style = getComputedStyle(el);
  const copy = document.createElement("div");
  for (const name of COPIED) copy.style.setProperty(name, style.getPropertyValue(name));
  const box = el.getBoundingClientRect();
  // What the scrollbar takes is not room the text wraps in.
  const scrollbar =
    el.offsetWidth -
    el.clientWidth -
    parseFloat(style.borderLeftWidth) -
    parseFloat(style.borderRightWidth);
  Object.assign(copy.style, {
    position: "absolute",
    top: "0",
    left: "0",
    visibility: "hidden",
    width: `${box.width - scrollbar}px`,
  });
  const mark = document.createElement("span");
  mark.textContent = el.value.slice(index) || ".";
  copy.append(el.value.slice(0, index), mark);
  document.body.append(copy);
  // The first of the mark's boxes is on the character's own line, however the rest wraps.
  const at = mark.getClientRects()[0]!;
  const origin = copy.getBoundingClientRect();
  copy.remove();
  const height = parseFloat(style.lineHeight) || at.height;
  // `at` is the glyphs' box, centered in the line's.
  const top = box.top + (at.top - origin.top) - (height - at.height) / 2 - scrollTop;
  return new DOMRect(
    box.left + (at.left - origin.left) - el.scrollLeft,
    Math.min(Math.max(top, box.top), box.bottom - height),
    0,
    height,
  );
}
