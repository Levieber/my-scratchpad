import { type LayoutSettings } from "@/web/components/notes/layout-settings";
import { NoteLayout } from "@/web/components/notes/note-layout";
import { ListMessage } from "@/web/components/shell/list-message";
import { Loading } from "@/web/components/shell/loading";
import { PageSection } from "@/web/components/shell/page";
import { useNotes } from "@/web/hooks/notes.hook";
import { t } from "@/web/lib/lang";

const RECENT_LIMIT = 10;

const RECENT_SETTINGS: LayoutSettings = {
  editable: true,
  sections: false,
  roomy: false,
  compact: false,
  columns: [],
  options: { get: () => undefined, set: () => {} },
};

const noop = () => {};

/** Latest updated notes on Home, rendered through the shared list layout and row component. */
export function RecentSection() {
  const { notes, answered, loading, stale } = useNotes("", RECENT_LIMIT);
  return (
    <PageSection id="recent" title={t.home.recent}>
      {!answered ? (
        <Loading shape="rows" />
      ) : notes.length === 0 ? (
        <ListMessage className="p-0">{t.notes.noNotes}</ListMessage>
      ) : (
        <NoteLayout
          layout="list"
          settings={RECENT_SETTINGS}
          listed={{
            top: [],
            rest: notes,
            searching: false,
            currentId: undefined,
            canLoadMore: false,
            answered,
            loading,
            stale,
            loadMore: noop,
          }}
        />
      )}
    </PageSection>
  );
}
