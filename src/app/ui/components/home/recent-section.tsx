import { useNotes } from "@/modules/notes/ui/hooks/notes.hook";
import { type LayoutSettings } from "@/modules/views/ui/components/layout-settings";
import { NoteLayout } from "@/modules/views/ui/components/note-layout";
import { PageSection } from "@/shared/ui/components/frame/page";
import { ListMessage } from "@/shared/ui/components/messages/list-message";
import { Loading } from "@/shared/ui/components/messages/loading";
import { t } from "@/shared/ui/helpers/lang";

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
