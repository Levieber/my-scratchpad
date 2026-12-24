// What sharing a note would bring along: the notes it links to and its embedded views show that
// aren't shared yet, counted once each, and how to say so.
import type { SharePreview } from "@/shared/domain/domain";

export type ShareSet = {
  /** Notes not shared yet, a note both linked and shown counted once. */
  count: number;
  /** What to ask the server for: only the kinds that would bring something. */
  flags: { embeds: boolean; links: boolean };
};

export function shareSet(preview: SharePreview | undefined): ShareSet {
  const linked = preview?.linked.filter((n) => !n.shared) ?? [];
  const embedded = preview?.embedded.filter((n) => !n.shared) ?? [];

  return {
    count: new Set([...linked, ...embedded].map((n) => n.id)).size,
    flags: { embeds: embedded.length > 0, links: linked.length > 0 },
  };
}
