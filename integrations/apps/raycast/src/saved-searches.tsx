import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";

import { describeError, listViews, viewUrl } from "./api";
import { NotesList } from "./search-notes";

export default function Command() {
  const { data, isLoading, error } = usePromise(listViews, [], {
    failureToastOptions: { title: "Could not list saved searches" },
  });

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter saved searches…">
      {!isLoading && (
        <List.EmptyView
          icon={error ? Icon.Warning : Icon.MagnifyingGlass}
          title={error ? describeError(error).title : "No saved searches"}
          description={
            error ? describeError(error).message : "Save a search in the app to see it here"
          }
        />
      )}
      {data?.map((view) => (
        <List.Item
          key={view.id}
          title={view.name}
          subtitle={view.query}
          icon={view.layout === "board" ? Icon.AppWindowGrid3x3 : Icon.List}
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
