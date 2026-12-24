import type { View } from "@/app/ui/helpers/api";
import { useEmbedListed } from "@/app/ui/hooks/listed.hook";
import { type Embed, embedOptions } from "@/modules/blocks/domain/embeds";
import { useNoteInputs } from "@/modules/blocks/ui/components/note-inputs";
import { computingOf } from "@/modules/blocks/ui/helpers/computing";
import { closeNote } from "@/modules/editor/ui/hooks/editor.hook";
import { sameTitle } from "@/modules/notes/domain/links";
import { useViews } from "@/modules/notes/ui/hooks/notes.hook";
import { useSearch } from "@/modules/search/ui/hooks/search.hook";
import { shownLayout, TABLE_COLUMNS } from "@/modules/views/domain/layouts";
import { sortOfOption } from "@/modules/views/domain/sorting";
import { NoteLayout } from "@/modules/views/ui/components/note-layout";
import { SortPicker } from "@/modules/views/ui/components/sort-picker";
import { useEmbedOptions } from "@/modules/views/ui/hooks/view-option.hook";
import { QuietButton } from "@/shared/ui/components/content/quiet";
import { BusyScope, BusySeam } from "@/shared/ui/components/messages/busy";
import { ListMessage } from "@/shared/ui/components/messages/list-message";
import { Loading } from "@/shared/ui/components/messages/loading";
import { PageBusy, usePageBusyCounter } from "@/shared/ui/components/messages/loading-bar";
import { t } from "@/shared/ui/helpers/lang";
import { cn } from "@/shared/ui/helpers/utils";
import { useWide } from "@/shared/ui/hooks/wide.hook";

/**
 * A `pad-view` block (blocks/domain/embeds.ts) shown live in the Read view: its search's notes, in its
 * layout, doing all the main list does with them. Options set here (a board's columns, a table's
 * order) are kept by the view it names, as the main list keeps them for the search in force;
 * what its block sets (`group:`, `columns:`) wins over the view's. The note it is in isn't among
 * its notes.
 */
export function EmbeddedView({ embed, nested = false }: { embed: Embed; nested?: boolean }) {
  const { views, answered } = useViews();
  const view = embed.view ? views.find((v) => sameTitle(v.name, embed.view!)) : undefined;
  const query = embed.query ?? view?.query;
  const label = embed.view ?? embed.query ?? "";
  return (
    <section
      aria-label={t.notes.embeddedView(label)}
      className={cn(
        "min-w-0 overflow-hidden rounded-lg border border-border bg-background text-base/normal",
        !nested && "my-3",
      )}
    >
      {query !== undefined ? (
        <Shown embed={embed} query={query} view={view} />
      ) : answered ? (
        <ListMessage className="p-1">{t.notes.noSavedView(embed.view ?? "")}</ListMessage>
      ) : (
        <Loading shape="rows" className="p-2" />
      )}
    </section>
  );
}

function Shown({
  embed,
  query,
  view,
}: {
  embed: Embed;
  query: string;
  /** The view it names, which keeps its options. */
  view: View | undefined;
}) {
  const label = embed.view ?? embed.query ?? "";
  const options = useEmbedOptions(view, embedOptions(embed));
  const noteInputs = useNoteInputs();
  const listed = useEmbedListed(
    query,
    embed.limit,
    embed.tz,
    sortOfOption(options.get("sort")),
    computingOf(options, noteInputs.inputs, noteInputs.host),
  );
  const { filter } = useSearch();
  const wide = useWide();
  // Its waits are its own, not the page's: its bar runs along the line under its header.
  const { busy, report } = usePageBusyCounter();
  return (
    <PageBusy value={report}>
      <BusyScope busy={busy}>
        <header className="flex items-center gap-2 border-b border-border px-3 py-1.5">
          <h3
            className={cn(
              "min-w-0 flex-1 truncate text-xs font-semibold text-muted-foreground",
              !embed.view && "font-mono",
            )}
          >
            {label}
          </h3>
          <SortPicker options={options} />
          <QuietButton
            onClick={() => {
              filter(query);
              // A phone shows the note or the list: the search is in the list.
              if (!wide) closeNote();
            }}
          >
            {t.notes.openAsSearch}
          </QuietButton>
        </header>
        <BusySeam />
        <div className="p-2">
          <NoteLayout
            layout={shownLayout(embed.layout ?? view?.layout ?? null).layout}
            listed={listed}
            settings={{
              editable: true,
              here: listed.currentId,
              sections: false,
              roomy: false,
              compact: true,
              query,
              unscoped: true,
              ...(embed.tz && { zone: embed.tz }),
              columns: TABLE_COLUMNS,
              options,
            }}
          />
        </div>
      </BusyScope>
    </PageBusy>
  );
}
