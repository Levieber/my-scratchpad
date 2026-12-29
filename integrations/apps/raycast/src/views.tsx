import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";

import { FailedList } from "./components/failed-list";
import { isBoard, listViews, viewUrl } from "./helpers/api";
import { NotesList } from "./search-notes";

export default function Command() {
  const { data, isLoading, error, revalidate } = usePromise(listViews, [], {
    failureToastOptions: { title: "Could not list views" },
  });

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter views…">
      {!isLoading && !error && (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title="No views"
          description="Save a search in the app to see it here"
        />
      )}
      {!isLoading && error && <FailedList error={error} onRetry={() => void revalidate()} />}
      {data?.map((view) => (
        <List.Item
          key={view.id}
          title={view.name}
          subtitle={view.query}
          icon={isBoard(view) ? Icon.AppWindowGrid3x3 : Icon.List}
          actions={
            <ActionPanel>
              <Action.Push
                title="Show Notes"
                icon={Icon.List}
                target={<NotesList initialSearch={view.query} navigationTitle={view.name} />}
              />
              <Action.OpenInBrowser title="Open in Browser" url={viewUrl(view)} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
