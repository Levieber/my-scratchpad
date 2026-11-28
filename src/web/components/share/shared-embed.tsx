import { type Embed, embedKey } from "@/shared/embeds";
import { ListMessage } from "@/web/components/shell/list-message";
import { QuietLink } from "@/web/components/shell/quiet";
import type { SharedNote } from "@/web/lib/api";

/**
 * An embedded view on a shared note's page: the notes it shows that are shared too, each a link
 * to its own page. The others stay out, and nothing says how many there were.
 */
export function SharedEmbed({ embed, found }: { embed: Embed; found: SharedNote["embeds"] }) {
  const key = embedKey(embed);
  const notes = found.find((e) => e.key === key)?.notes ?? [];
  const label = embed.view ?? embed.query ?? "";
  return (
    <section
      aria-label={`Embedded view: ${label}`}
      className="my-3 rounded-lg border border-border p-2 text-base/normal"
    >
      {notes.length === 0 ? (
        <ListMessage className="p-1">An embedded view: its notes aren't shared.</ListMessage>
      ) : (
        <ul className="flex flex-col gap-0.5 p-1">
          {notes.map((n) => (
            <li key={n.path}>
              <QuietLink className="text-foreground" href={n.path}>
                {n.title || "Untitled"}
              </QuietLink>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
