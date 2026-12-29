import {
  describeSaved,
  isUnconfirmed,
  listTags,
  Note,
  previewLinkRename,
  renameLinks,
  updateNote,
} from "@integrations/apps/raycast/src/helpers/api";
import {
  failed,
  failedSave,
  type Reload,
  SOMEONE_NEW,
} from "@integrations/apps/raycast/src/helpers/failures";
import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Form,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useForm, usePromise } from "@raycast/utils";

// What the PWA asks after a rename: the [[old title]] links elsewhere follow only if the person says so.
export async function offerLinkUpdate(renamed: Note, from: string) {
  if (!from.trim() || from === renamed.title) return;
  const affected = await previewLinkRename(renamed.id, from).catch(() => []);
  if (affected.length === 0) return;
  const titles = affected
    .slice(0, 5)
    .map((n) => `• ${n.title || "Untitled"}`)
    .join("\n");
  const more = affected.length > 5 ? `\n…and ${affected.length - 5} more` : "";
  const confirmed = await confirmAlert({
    title: `Update ${affected.length} ${affected.length === 1 ? "link" : "links"}?`,
    message: `These notes link to [[${from}]]:\n${titles}${more}`,
    primaryAction: { title: "Update Links" },
    dismissAction: { title: "Keep as Is", style: Alert.ActionStyle.Cancel },
  });
  if (!confirmed) return;
  try {
    const changed = await renameLinks(renamed, from);
    await showToast({
      style: Toast.Style.Success,
      title: `${changed.length} ${changed.length === 1 ? "link" : "links"} updated`,
    });
  } catch (error) {
    await showToast(failed(error));
  }
}

type Values = { title: string; body: string; tags: string[] };

export function EditNoteForm({ note, onSaved }: { note: Note; onSaved: Reload }) {
  const { pop } = useNavigation();
  // A toast of its own would replace the one that says how the save went, with its Copy Text.
  const {
    data: tags = [],
    isLoading,
    error: tagsError,
  } = usePromise(listTags, [], { onError: () => {} });
  // Keep the note's own tags pickable even before the list arrives.
  const choices = [...new Set([...note.tags, ...tags.map((t) => t.tag)])];

  const { handleSubmit, itemProps } = useForm<Values>({
    initialValues: { title: note.title, body: note.body, tags: note.tags },
    async onSubmit(values) {
      if (!values.title.trim() && !values.body.trim()) {
        await showToast({ style: Toast.Style.Failure, title: "Enter a title or a body" });
        return false;
      }
      const toast = await showToast({ style: Toast.Style.Animated, title: "Saving…" });
      try {
        const saved = await updateNote(note, {
          title: values.title.trim(),
          body: values.body,
          tags: values.tags,
        });
        Object.assign(toast, {
          style: Toast.Style.Success,
          ...describeSaved("Note saved", saved),
        });
        await offerLinkUpdate(saved, note.title);
        onSaved();
        pop();
        return true;
      } catch (error) {
        Object.assign(
          toast,
          failedSave(error, [values.title, values.body], () => onSaved(SOMEONE_NEW)),
        );
        if (isUnconfirmed(error)) onSaved({ quiet: true });
        return false;
      }
    },
  });

  return (
    <Form
      isLoading={isLoading}
      navigationTitle="Edit Note"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save" onSubmit={handleSubmit} />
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
        {choices.map((tag) => (
          <Form.TagPicker.Item key={tag} value={tag} title={tag} />
        ))}
      </Form.TagPicker>
    </Form>
  );
}
