import {
  Action,
  ActionPanel,
  Form,
  open,
  popToRoot,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useForm, usePromise } from "@raycast/utils";

import { createNote, describeSaved, isUnconfirmed, listTags, noteUrl } from "./helpers/api";
import { failedSave, type Reload, SOMEONE_NEW } from "./helpers/failures";

type Values = { title: string; body: string; tags: string[] };

// `onCreated` when pushed from the list: it goes back there instead of closing Raycast.
export function CreateNoteForm({ onCreated }: { onCreated?: Reload }) {
  const { pop } = useNavigation();
  // A toast of its own would replace the one that says how the save went, with its Copy Text.
  const {
    data: tags = [],
    isLoading,
    error: tagsError,
  } = usePromise(listTags, [], { onError: () => {} });

  const { handleSubmit, itemProps } = useForm<Values>({
    async onSubmit(values) {
      // The server refuses a note with neither (emptyNote); say so before asking it.
      if (!values.title.trim() && !values.body.trim()) {
        await showToast({ style: Toast.Style.Failure, title: "Enter a title or a body" });
        return false;
      }
      const toast = await showToast({ style: Toast.Style.Animated, title: "Creating note…" });
      try {
        const note = await createNote({
          title: values.title.trim(),
          body: values.body,
          tags: values.tags,
        });
        Object.assign(toast, {
          style: Toast.Style.Success,
          ...describeSaved("Note created", note),
        });
        toast.primaryAction = {
          title: "Open in Browser",
          onAction: () => void open(noteUrl(note.id)),
        };
        if (onCreated) {
          onCreated();
          pop();
        } else {
          await popToRoot();
        }
        return true;
      } catch (error) {
        // The form stays open with what was typed, to try again.
        Object.assign(
          toast,
          failedSave(error, [values.title, values.body], () => onCreated?.(SOMEONE_NEW)),
        );
        // The list behind is where the person looks for it.
        if (isUnconfirmed(error)) onCreated?.({ quiet: true });
        return false;
      }
    },
    initialValues: { title: "", body: "", tags: [] },
  });

  return (
    <Form
      isLoading={isLoading}
      // Opened as the command itself, Raycast names the screen after it.
      navigationTitle={onCreated && "New Note"}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Note" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField title="Title" placeholder="Note title" {...itemProps.title} />
      <Form.TextArea title="Body" placeholder="Markdown" enableMarkdown {...itemProps.body} />
      <Form.TagPicker
        title="Tags"
        placeholder={tagsError ? "Could not load tags" : "Choose tags"}
        {...itemProps.tags}
      >
        {tags.map(({ tag }) => (
          <Form.TagPicker.Item key={tag} value={tag} title={tag} />
        ))}
      </Form.TagPicker>
    </Form>
  );
}

export default function Command() {
  return <CreateNoteForm />;
}
