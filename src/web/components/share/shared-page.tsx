import { lazy, Suspense, useEffect, useMemo } from "react";

import { ListMessage } from "@/web/components/shell/list-message";
import { GUTTER, WIDTH } from "@/web/components/shell/page";
import { useSharedNote } from "@/web/hooks/shares.hook";
import { ago } from "@/web/lib/listing";
import { leavesOut, linkPaths } from "@/web/lib/shared-note";
import { cn } from "@/web/lib/utils";

import { LeftOut } from "./left-out";
import { SharedEmbed } from "./shared-embed";

// The renderer is a chunk of its own, as in the app's Read view (note-markdown.tsx).
const NoteMarkdown = lazy(() =>
  import("@/web/components/editor/note-markdown").then((m) => ({ default: m.NoteMarkdown })),
);

/**
 * A shared note, for whoever holds its link: the note and nothing of the app around it (no list,
 * no token, no service worker, web/main.tsx). A link to another note, and an embedded view's
 * notes, lead to their own pages when those are shared too; what isn't is said once, under it.
 */
export function SharedPage({ token }: { token: string }) {
  const { note, problem } = useSharedNote(token);
  const paths = useMemo(() => (note ? linkPaths(note) : new Map<string, string>()), [note]);
  useEffect(() => {
    if (note) document.title = note.title || "Shared note";
  }, [note]);

  return (
    // The note's own column (`reading`), so a visitor reads it as its owner does.
    <main
      data-slot="pad-shared"
      className={cn("h-dvh scroll-column py-8 max-wide:py-5", GUTTER, WIDTH.reading)}
    >
      {note ? (
        <article className="flex flex-col gap-1">
          <p className="text-xs text-muted-foreground">
            Shared note · updated {ago(note.updated_at)}
          </p>
          <div className="text-base/relaxed">
            <Suspense fallback={<ListMessage className="p-0">Loading…</ListMessage>}>
              <NoteMarkdown
                body={note.body}
                linkTo={(target) => paths.get(target) ?? null}
                renderEmbed={(embed) => <SharedEmbed embed={embed} found={note.embeds} />}
              />
            </Suspense>
          </div>
          {leavesOut(note) && <LeftOut />}
        </article>
      ) : problem ? (
        <section className="flex flex-col gap-2 pt-[20vh] text-center">
          <h1 className="text-title font-bold">
            {problem === "gone" ? "This link doesn't work" : "Can't load this note"}
          </h1>
          <p className="text-sm text-muted-foreground">
            {problem === "gone"
              ? "It was revoked, or the note was deleted. Ask whoever sent it for a new one."
              : problem === "offline"
                ? "You seem to be offline. Try again once you're connected."
                : "Something went wrong. Try reloading the page."}
          </p>
        </section>
      ) : (
        <ListMessage className="pt-[20vh] text-center">Loading…</ListMessage>
      )}
    </main>
  );
}
