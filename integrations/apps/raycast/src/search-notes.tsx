import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  confirmAlert,
  Form,
  Icon,
  Keyboard,
  LaunchProps,
  List,
  openExtensionPreferences,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useRef, useState } from "react";

import { hiddenFirst, textHidden } from "@/modules/sharing/domain/text-hidden";

import { AppendForm } from "./components/append-text";
import { EditNoteForm, offerLinkUpdate } from "./components/edit-note";
import { History } from "./components/history";
import { CreateNoteForm } from "./create-note";
import {
  deleteNote,
  describeError,
  describeSaved,
  describeSearch,
  getNote,
  isUnconfirmed,
  listNotes,
  listPins,
  Note,
  noteUrl,
  PAGE_SIZE,
  pageOf,
  pinNote,
  updateNote,
  restoreNote,
  ScratchpadError,
  shareNote,
  signOut,
  trashUrl,
  unpinNote,
  unshareNote,
} from "./helpers/api";
import type { Reload } from "./helpers/failed-save";

// `initialSearch` from a saved view: the list opens on its search, still editable.
// `focusNoteId` from the widget's "Open in Raycast": that note comes first, so it's selected, until the search changes.
export function NotesList({
  initialSearch = "",
  navigationTitle,
  focusNoteId,
}: {
  initialSearch?: string;
  navigationTitle?: string;
  focusNoteId?: string;
}) {
  const [search, setSearch] = useState(initialSearch);
  const quiet = useRef(false);
  const failed = (title: string) => (e: Error) =>
    quiet.current
      ? undefined
      : void showFailureToast(e, {
          title,
          primaryAction: {
            title: "Retry",
            onAction: (toast) => {
              void toast.hide();
              reload();
            },
          },
        });
  const {
    data: listed,
    isLoading,
    error,
    revalidate,
    mutate,
    pagination,
  } = usePromise(
    (q: string) =>
      async ({ page }: { page: number }) =>
        pageOf(await listNotes(q, PAGE_SIZE, page * PAGE_SIZE)),
    [search],
    { onError: failed("Could not list notes") },
  );
  const {
    data: focused,
    isLoading: isLoadingFocused,
    revalidate: revalidateFocused,
  } = usePromise(async (id: string | undefined) => (id ? getNote(id) : undefined), [focusNoteId], {
    onError: failed("Could not open the note"),
  });
  // A list still loading when a form opens would say it failed over what the form says of the save.
  const hush = () => {
    quiet.current = true;
  };
  // The focused note comes from its own fetch: a note past the list's first page is shown from it,
  // so it reloads too, or an edit would send a version that is no longer the note's.
  const reload: Reload = ({ quiet: quietly } = { quiet: false }) => {
    quiet.current = quietly;
    void revalidate();
    if (focusNoteId) void revalidateFocused();
  };
  // Deleting it drops it from the top too: it comes from its own fetch, which the delete doesn't touch.
  const [focusDismissed, setFocusDismissed] = useState(false);
  // The listed copy is the fresher one after an edit, since the list is what reloads.
  const top =
    focused && !focusDismissed && search === initialSearch
      ? (listed?.find((n) => n.id === focused.id) ?? focused)
      : undefined;
  // Once each: a note saved while the person scrolls moves up, and the next page repeats another.
  const shown = [...(top ? [top] : []), ...(listed ?? [])];
  const data = [...new Map(shown.map((n) => [n.id, n])).values()];

  // The pins are another list: a failure to read them only hides the pin state, so no toast of its own.
  const { data: pins, mutate: mutatePins } = usePromise(listPins, [], { onError: () => {} });
  const pinned = new Set((pins ?? []).map((n) => n.id));

  async function togglePin(note: Note) {
    const pin = !pinned.has(note.id);
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: pin ? "Pinning…" : "Unpinning…",
    });
    try {
      await mutatePins(pin ? pinNote(note.id) : unpinNote(note.id), {
        optimisticUpdate: (current) =>
          pin ? [...(current ?? []), note] : (current ?? []).filter((n) => n.id !== note.id),
      });
      toast.style = Toast.Style.Success;
      toast.title = pin ? "Note pinned" : "Note unpinned";
    } catch (e) {
      Object.assign(toast, { style: Toast.Style.Failure, ...describeError(e) });
    }
  }

  async function remove(note: Note) {
    const confirmed = await confirmAlert({
      title: `Delete "${note.title || "Untitled"}"?`,
      message: "It stays in the trash for 30 days.",
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    const toast = await showToast({ style: Toast.Style.Animated, title: "Deleting…" });
    const wasFocused = note.id === focused?.id;
    if (wasFocused) setFocusDismissed(true);
    try {
      await mutate(deleteNote(note), {
        optimisticUpdate: (notes) => (notes ?? []).filter((n) => n.id !== note.id),
      });
      toast.style = Toast.Style.Success;
      toast.title = "Note deleted";
      toast.primaryAction = {
        title: "Undo",
        onAction: () =>
          void restoreNote(note.id)
            .then(() => showToast({ style: Toast.Style.Success, title: "Note restored" }))
            .then(
              () => {
                // Restored, it is the note the widget opened again: back at the top.
                if (wasFocused) setFocusDismissed(false);
                reload();
              },
              (e: unknown) => showToast({ style: Toast.Style.Failure, ...describeError(e) }),
            ),
      };
    } catch (e) {
      if (wasFocused) setFocusDismissed(false);
      Object.assign(toast, { style: Toast.Style.Failure, ...describeError(e) });
    }
  }

  const mistakes = describeSearch(search);
  const unauthorized = error instanceof ScratchpadError && error.status === 401;

  return (
    <List
      navigationTitle={navigationTitle}
      isLoading={isLoading || isLoadingFocused}
      isShowingDetail={data.length > 0}
      filtering={false}
      throttle
      pagination={pagination}
      searchText={search}
      searchBarPlaceholder="Search (supports #tag, author:agent, in:page)…"
      onSearchTextChange={(text) => {
        quiet.current = false;
        setSearch(text);
      }}
    >
      {error && data.length === 0 ? (
        <List.EmptyView
          icon={Icon.Warning}
          title={describeError(error).title}
          description={describeError(error).message}
          actions={
            <ActionPanel>
              {/* Signed out, trying again opens the consent screen. */}
              <Action
                title={unauthorized ? "Sign in" : "Try Again"}
                icon={unauthorized ? Icon.Person : Icon.ArrowClockwise}
                onAction={() => reload()}
              />
              <Action
                title="Change Server…"
                icon={Icon.Gear}
                onAction={() => void openExtensionPreferences()}
              />
            </ActionPanel>
          }
        />
      ) : isLoading || isLoadingFocused ? null : (
        <List.EmptyView
          title={search ? "No results" : "No notes yet"}
          description={mistakes}
          actions={
            <ActionPanel>
              <Action.Push
                title="New Note"
                icon={Icon.Plus}
                onPush={hush}
                target={<CreateNoteForm onCreated={reload} />}
              />
            </ActionPanel>
          }
        />
      )}
      <List.Section title="Notes" subtitle={mistakes}>
        {data.map((note) => (
          <List.Item
            key={note.id}
            title={note.title || "Untitled"}
            icon={note.subpages > 0 ? Icon.Folder : Icon.Document}
            accessories={pinned.has(note.id) ? [{ icon: Icon.Pin, tooltip: "Pinned" }] : undefined}
            detail={
              <List.Item.Detail
                markdown={note.body || "_(empty)_"}
                metadata={
                  <List.Item.Detail.Metadata>
                    {note.tags.length > 0 && (
                      <List.Item.Detail.Metadata.TagList title="Tags">
                        {note.tags.map((tag: string) => (
                          <List.Item.Detail.Metadata.TagList.Item key={tag} text={tag} />
                        ))}
                      </List.Item.Detail.Metadata.TagList>
                    )}
                    <List.Item.Detail.Metadata.Label title="Author" text={note.author} />
                    <List.Item.Detail.Metadata.Label
                      title="Updated"
                      text={new Date(note.updated_at).toLocaleString()}
                    />
                  </List.Item.Detail.Metadata>
                }
              />
            }
            actions={
              <ActionPanel>
                <ActionPanel.Section>
                  <Action.OpenInBrowser title="Open in Browser" url={noteUrl(note.id)} />
                  <Action.Push
                    title="Edit"
                    icon={Icon.Pencil}
                    shortcut={Keyboard.Shortcut.Common.Edit}
                    onPush={hush}
                    target={<EditNoteForm note={note} onSaved={reload} />}
                  />
                  <Action.Push
                    title="Append Text"
                    icon={Icon.TextInput}
                    shortcut={{
                      macOS: { modifiers: ["cmd", "shift"], key: "a" },
                      Windows: { modifiers: ["ctrl", "shift"], key: "a" },
                    }}
                    onPush={hush}
                    target={<AppendForm note={note} onAppended={reload} />}
                  />
                  <Action.Push
                    title="Show History"
                    icon={Icon.Clock}
                    shortcut={{
                      macOS: { modifiers: ["cmd", "shift"], key: "h" },
                      Windows: { modifiers: ["ctrl", "shift"], key: "h" },
                    }}
                    target={<History note={note} />}
                  />
                  <Action.CopyToClipboard title="Copy Body" content={note.body} />
                  <Action.CopyToClipboard
                    title="Copy Link"
                    content={noteUrl(note.id)}
                    shortcut={Keyboard.Shortcut.Common.Copy}
                  />
                  <Action
                    title="Copy Share Link"
                    icon={Icon.Globe}
                    shortcut={{
                      macOS: { modifiers: ["cmd", "shift"], key: "l" },
                      Windows: { modifiers: ["ctrl", "shift"], key: "l" },
                    }}
                    onAction={() => void share(note)}
                  />
                  <ActionPanel.Submenu
                    title="Copy ID or Title…"
                    icon={Icon.Clipboard}
                    shortcut={{
                      macOS: { modifiers: ["cmd", "shift"], key: "i" },
                      Windows: { modifiers: ["ctrl", "shift"], key: "i" },
                    }}
                  >
                    <Action.CopyToClipboard title="Copy ID" content={note.id} />
                    <Action.CopyToClipboard title="Copy Title" content={note.title || "Untitled"} />
                  </ActionPanel.Submenu>
                </ActionPanel.Section>
                <ActionPanel.Section>
                  <Action
                    title={pinned.has(note.id) ? "Unpin" : "Pin"}
                    icon={pinned.has(note.id) ? Icon.PinDisabled : Icon.Pin}
                    shortcut={Keyboard.Shortcut.Common.Pin}
                    onAction={() => void togglePin(note)}
                  />
                  <Action.Push
                    title="Rename"
                    icon={Icon.Text}
                    shortcut={{
                      macOS: { modifiers: ["cmd", "shift"], key: "e" },
                      Windows: { modifiers: ["ctrl", "shift"], key: "e" },
                    }}
                    onPush={hush}
                    target={<RenameForm note={note} onRenamed={reload} />}
                  />
                  <Action.Push
                    title="New Note"
                    icon={Icon.Plus}
                    shortcut={Keyboard.Shortcut.Common.New}
                    onPush={hush}
                    target={<CreateNoteForm onCreated={reload} />}
                  />
                  <Action
                    title="Delete"
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    shortcut={Keyboard.Shortcut.Common.Remove}
                    onAction={() => void remove(note)}
                  />
                </ActionPanel.Section>
                <ActionPanel.Section>
                  <Action
                    title="Reload"
                    icon={Icon.ArrowClockwise}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                    onAction={() => reload()}
                  />
                  <Action.OpenInBrowser title="Open Trash" icon={Icon.Trash} url={trashUrl()} />
                  {/* Signing out keeps the address, so Raycast doesn't ask for it again. */}
                  <Action
                    title="Change Server…"
                    icon={Icon.Gear}
                    onAction={() => void openExtensionPreferences()}
                  />
                  <Action title="Sign out" icon={Icon.Logout} onAction={() => void leave(reload)} />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}

// Copies the note's public link, making it if it has none.
async function share(note: Note) {
  const toast = await showToast({ style: Toast.Style.Animated, title: "Creating share link…" });
  try {
    const { share: made, text_hidden } = await shareNote(note.id);
    await Clipboard.copy(made.url);
    toast.style = Toast.Style.Success;
    toast.title = "Share link copied";
    const hidden = hiddenFirst(note.id, text_hidden);
    toast.message = hidden ? textHidden(hidden.title) : made.url;
    toast.primaryAction = {
      title: "Stop Sharing",
      onAction: () =>
        void unshareNote(note.id).then(
          () => showToast({ style: Toast.Style.Success, title: "Stopped sharing" }),
          (e: unknown) => showToast({ style: Toast.Style.Failure, ...describeError(e) }),
        ),
    };
  } catch (e) {
    Object.assign(toast, { style: Toast.Style.Failure, ...describeError(e) });
  }
}

// Ends the grant at the server too; the next request asks to sign in again.
async function leave(then: () => void) {
  const confirmed = await confirmAlert({
    title: "Sign out of the scratchpad?",
    message:
      "Raycast leaves Account & access › Connected apps; signing in again asks for approval.",
    primaryAction: { title: "Sign out", style: Alert.ActionStyle.Destructive },
  });
  if (!confirmed) return;
  await signOut();
  await showToast({ style: Toast.Style.Success, title: "Signed out" });
  then();
}

function RenameForm({ note, onRenamed }: { note: Note; onRenamed: Reload }) {
  const { pop } = useNavigation();

  async function submit({ title }: { title: string }) {
    if (title.trim() === note.title) {
      pop();
      return;
    }
    const toast = await showToast({ style: Toast.Style.Animated, title: "Renaming…" });
    try {
      const renamed = await updateNote(note, { title: title.trim() });
      Object.assign(toast, {
        style: Toast.Style.Success,
        ...describeSaved("Note renamed", renamed),
      });
      await offerLinkUpdate(renamed, note.title);
      onRenamed();
      pop();
    } catch (e) {
      Object.assign(toast, { style: Toast.Style.Failure, ...describeError(e) });
      if (isUnconfirmed(e)) onRenamed({ quiet: true });
    }
  }

  return (
    <Form
      navigationTitle="Rename Note"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Rename"
            onSubmit={(values: { title: string }) => void submit(values)}
          />
        </ActionPanel>
      }
    >
      <Form.TextField id="title" title="Title" placeholder="Note title" defaultValue={note.title} />
    </Form>
  );
}

// The widget launches this with `{ noteId }` to open one note here instead of in the browser.
export default function Command({
  launchContext,
}: LaunchProps<{ launchContext: { noteId?: string } }>) {
  return <NotesList focusNoteId={launchContext?.noteId} />;
}
