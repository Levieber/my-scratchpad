// A control a re-render takes away and draws again elsewhere keeps focus: pinning a note from its
// menu moves its row into Pinned, which remounts the row and the menu's trigger, and focus would
// fall to the page, so the next Tab started from the top. Focus follows the note instead.

const ATTRIBUTE = "data-follows-focus";

/**
 * Whether focus is on `el` or in its menu. A menu that has just closed is still drawn for a frame
 * with focus in it, but its trigger no longer names it: the menu, named by its trigger, still
 * points back at it.
 */
const ids = (owner: Element, attribute: string) =>
  (owner.getAttribute(attribute) ?? "").split(/\s+/);

function holdsFocus(el: HTMLElement) {
  const active = document.activeElement;
  if (active === el) return true;
  const popup = active?.closest("[role=menu]");
  if (!popup) return false;
  return (
    (!!popup.id && ids(el, "aria-controls").includes(popup.id)) ||
    (!!el.id && ids(popup, "aria-labelledby").includes(el.id))
  );
}

/**
 * A ref for a control that stands for `key` (a note's Options: "note-menu:<id>"). Removed while
 * it or its menu has focus, focus goes to the control drawn for the same key, the nearest first.
 */
export const followsFocus = (key: string) => (el: HTMLElement | null) => {
  if (!el) return undefined;
  el.setAttribute(ATTRIBUTE, key);
  return () => {
    if (!holdsFocus(el)) return;
    const scope = el.closest("nav, main, aside, [role=dialog]");
    // After the commit that removed it, which drew its replacement too.
    queueMicrotask(() => {
      if (el.isConnected) return;
      const active = document.activeElement;
      if (active && active !== document.body) return;
      const selector = `[${ATTRIBUTE}="${CSS.escape(key)}"]`;
      const next =
        (scope?.isConnected ? scope.querySelector<HTMLElement>(selector) : null) ??
        document.querySelector<HTMLElement>(selector);
      next?.focus({ preventScroll: true });
    });
  };
};
