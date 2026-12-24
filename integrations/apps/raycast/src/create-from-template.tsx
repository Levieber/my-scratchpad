import {
  Action,
  ActionPanel,
  Form,
  Icon,
  List,
  open,
  popToRoot,
  showToast,
  Toast,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";

import { localNow } from "@/modules/notes/domain/templates";

import {
  createNote,
  describeError,
  describeSaved,
  listTemplates,
  noteUrl,
  Template,
} from "./helpers/api";

/** The server fills the template in; `now` is this device's clock, for its `{{date}}`. */
async function create(template: Template, title = "") {
  const toast = await showToast({ style: Toast.Style.Animated, title: "Creating note…" });
  try {
    const note = await createNote({
      template: template.id,
      now: localNow(),
      ...(title.trim() && { title: title.trim() }),
    });
    Object.assign(toast, { style: Toast.Style.Success, ...describeSaved("Note created", note) });
    toast.primaryAction = {
      title: "Open in Browser",
      onAction: () => void open(noteUrl(note.id)),
    };
    await popToRoot();
  } catch (error) {
    Object.assign(toast, { style: Toast.Style.Failure, ...describeError(error) });
  }
}

function TitleForm({ template }: { template: Template }) {
  return (
    <Form
      navigationTitle={template.title}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Create Note"
            onSubmit={({ title }: { title: string }) => void create(template, title)}
          />
        </ActionPanel>
      }
    >
      <Form.TextField id="title" title="Title" placeholder={template.title} />
    </Form>
  );
}

export default function Command() {
  const { data, isLoading, error } = usePromise(listTemplates, [], {
    failureToastOptions: { title: "Could not list templates" },
  });

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={(data?.length ?? 0) > 0}
      searchBarPlaceholder="Filter templates…"
    >
      {!isLoading && (
        <List.EmptyView
          icon={error ? Icon.Warning : Icon.Document}
          title={error ? describeError(error).title : "No templates"}
          description={
            error ? describeError(error).message : "Tag a note kind:template to use it as one"
          }
        />
      )}
      {data?.map((template) => (
        <List.Item
          key={template.id}
          title={template.title || "Untitled"}
          icon={Icon.Document}
          detail={<List.Item.Detail markdown={template.body || "_(empty)_"} />}
          actions={
            <ActionPanel>
              <Action title="Create Note" icon={Icon.Plus} onAction={() => void create(template)} />
              <Action.Push
                title="Create with Another Title"
                icon={Icon.Text}
                target={<TitleForm template={template} />}
              />
              <Action.OpenInBrowser title="Open Template in Browser" url={noteUrl(template.id)} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
