import { FailedList } from "@integrations/apps/raycast/src/components/failed-list";
import {
  dateTime,
  getRevision,
  listRevisions,
  Note,
  noteUrl,
  pageOf,
} from "@integrations/apps/raycast/src/helpers/api";
import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";

/** A note's versions, each previewed; going back to one is done in the app. */
export function History({ note }: { note: Note }) {
  const { data, isLoading, error, pagination, revalidate } = usePromise(
    (id: string) =>
      async ({ page }: { page: number }) =>
        pageOf(await listRevisions(id, page)),
    [note.id],
    { failureToastOptions: { title: "Could not list the history" } },
  );
  // A list has no bodies: the selected version's is read when it is selected.
  const [selected, setSelected] = useState<string | null>(null);
  const { data: open, isLoading: isOpening } = usePromise(
    async (id: string, rev: string | null) => (rev ? getRevision(id, Number(rev)) : undefined),
    [note.id, selected],
    { failureToastOptions: { title: "Could not open this version" } },
  );

  return (
    <List
      navigationTitle={`History of ${note.title || "Untitled"}`}
      isLoading={isLoading || isOpening}
      isShowingDetail={(data?.length ?? 0) > 0}
      searchBarPlaceholder="Filter by title or author…"
      onSelectionChange={setSelected}
      pagination={pagination}
    >
      {!isLoading && !error && <List.EmptyView icon={Icon.Clock} title="No versions" />}
      {!isLoading && error && <FailedList error={error} onRetry={() => void revalidate()} />}
      {data?.map((revision) => {
        const shown = open?.id === revision.id ? open : undefined;
        return (
          <List.Item
            key={revision.id}
            id={String(revision.id)}
            // A row needs a name: the version's own title, when there is no date.
            title={dateTime(revision.updated_at) ?? (revision.title || "Untitled")}
            keywords={[revision.title, revision.author]}
            accessories={[
              {
                text: `+${revision.added} −${revision.removed}`,
                tooltip: "Lines added and removed",
              },
            ]}
            detail={
              <List.Item.Detail
                isLoading={!shown && isOpening}
                markdown={shown && (shown.body || "_(empty)_")}
                metadata={
                  <List.Item.Detail.Metadata>
                    <List.Item.Detail.Metadata.Label
                      title="Title"
                      text={revision.title || "Untitled"}
                    />
                    <List.Item.Detail.Metadata.Label title="Author" text={revision.author} />
                    {revision.tags.length > 0 && (
                      <List.Item.Detail.Metadata.TagList title="Tags">
                        {revision.tags.map((tag) => (
                          <List.Item.Detail.Metadata.TagList.Item key={tag} text={tag} />
                        ))}
                      </List.Item.Detail.Metadata.TagList>
                    )}
                  </List.Item.Detail.Metadata>
                }
              />
            }
            actions={
              <ActionPanel>
                <Action.OpenInBrowser title="Open Note in Browser" url={noteUrl(note.id)} />
                {shown && <Action.CopyToClipboard title="Copy This Version" content={shown.body} />}
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
