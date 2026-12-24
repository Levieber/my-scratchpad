// The headings of a shared note, as its page shows them: listed in its outline, linked to, and
// gone to. Only the body's own: an embedded note's glimpse may have headings with the same ids.
import { shareHeadingHash } from "@/shared/domain/pages";

export type Heading = { id: string; text: string; level: number };

/** Fewer than this need no outline: the page shows them at a glance. */
export const OUTLINE_FROM = 3;

const BODY = "[data-slot=pad-shared-body]";

const outlined = () => [...document.querySelectorAll<HTMLElement>(`${BODY} > :is(h2, h3)[id]`)];

export const headingsShown = (): Heading[] =>
  outlined().map((el) => ({
    id: el.id,
    text: el.querySelector("[data-heading-text]")?.textContent ?? el.textContent,
    level: Number(el.tagName[1]),
  }));

export function scrollToHeading(id: string) {
  const heading = document.querySelector<HTMLElement>(`${BODY} > [id="${CSS.escape(id)}"]`);
  if (!heading) return;
  heading.scrollIntoView({ block: "start" });
  // The keyboard and a screen reader go on from there, as after following a link.
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
}

/** The address of a heading on this page, which keeps the link's secret. */
export const headingHref = (id: string) => shareHeadingHash(location, id);

/** Goes to a heading and puts it in the address, for the next reload, Back, or whoever is sent it. */
export function goToHeading(id: string) {
  history.pushState(null, "", headingHref(id));
  scrollToHeading(id);
}

/** The heading being read: the last one at or above the top, or the last of all at the page's end. */
export function headingRead() {
  const all = outlined();
  const { scrollHeight } = document.documentElement;
  if (scrollY > 0 && scrollY + innerHeight >= scrollHeight - 1) return all.at(-1)?.id ?? "";
  return all.findLast((el) => el.getBoundingClientRect().top <= 80)?.id ?? "";
}
