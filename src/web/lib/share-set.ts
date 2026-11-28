// What sharing a note would bring along: the notes it links to and its embedded views show that
// aren't shared yet, counted once each, and how to say so.
import type { SharePreview } from "@/shared/domain";

export type ShareSet = {
  /** Notes not shared yet, a note both linked and shown counted once. */
  count: number;
  /** What to ask the server for: only the kinds that would bring something. */
  flags: { embeds: boolean; links: boolean };
  /** Where they come from, to end "the N notes …". */
  from: string;
};

export function shareSet(preview: SharePreview | undefined): ShareSet {
  const linked = preview?.linked.filter((n) => !n.shared) ?? [];
  const embedded = preview?.embedded.filter((n) => !n.shared) ?? [];
  const from =
    linked.length && embedded.length
      ? "it links to or its embedded views show"
      : linked.length
        ? "it links to"
        : "its embedded views show";
  return {
    count: new Set([...linked, ...embedded].map((n) => n.id)).size,
    flags: { embeds: embedded.length > 0, links: linked.length > 0 },
    from,
  };
}

export const notesCount = (n: number) => (n === 1 ? "1 note" : `${n} notes`);
