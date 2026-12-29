import {
  appendNote,
  describeSaved,
  isUnconfirmed,
  Note,
} from "@integrations/apps/raycast/src/helpers/api";
import {
  failedSave,
  type Reload,
  SOMEONE_NEW,
} from "@integrations/apps/raycast/src/helpers/failures";
import { Action, ActionPanel, Form, showToast, Toast, useNavigation } from "@raycast/api";
import { useForm } from "@raycast/utils";

/** Adds to the end of a note without opening the rest of it, so nothing written since is lost. */
export function AppendForm({ note, onAppended }: { note: Note; onAppended: Reload }) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<{ text: string }>({
    initialValues: { text: "" },
    validation: { text: (value) => (value?.trim() ? undefined : "Enter the text to append") },
    async onSubmit({ text }) {
      const toast = await showToast({ style: Toast.Style.Animated, title: "Appending…" });
      try {
        const saved = await appendNote(note.id, text);
        Object.assign(toast, {
          style: Toast.Style.Success,
          ...describeSaved("Text appended", saved),
        });
        onAppended();
        pop();
        return true;
      } catch (error) {
        // The form stays open with what was typed, to try again.
        Object.assign(
          toast,
          failedSave(error, [text], () => onAppended(SOMEONE_NEW)),
        );
        if (isUnconfirmed(error)) onAppended({ quiet: true });
        return false;
      }
    },
  });

  return (
    <Form
      navigationTitle={`Append to ${note.title || "Untitled"}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Append Text" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextArea title="Text" placeholder="Markdown" enableMarkdown {...itemProps.text} />
    </Form>
  );
}
