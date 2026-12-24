import {
  account,
  describeError,
  Note,
  notePreview,
  ScratchpadError,
  widgetApi,
} from "@integrations/apps/raycast/src/helpers/api";
import {
  Action,
  ActionPanel,
  getPreferenceValues,
  Icon,
  launchCommand,
  LaunchType,
  openExtensionPreferences,
  showToast,
  Toast,
  Widget,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";

const { listNotes, listPins, noteUrl, unpinNote } = widgetApi;

type Source = "recent" | "pinned" | "tag";

// Lowercase and without the #, as the scratchpad keeps tags.
const cleanTag = (tag: string | undefined) => (tag ?? "").trim().replace(/^#+/, "").toLowerCase();

// `_account` is there for the cache: what it keeps is told apart by these arguments.
async function loadNotes(
  _account: string,
  source: Source,
  tag: string,
  count: number,
): Promise<Note[]> {
  if (source === "pinned") return (await listPins()).slice(0, count);
  if (source === "tag") return tag ? listNotes(`#${tag}`, count) : [];
  return listNotes("", count);
}

// "now", "5m", "3h", "2d", then the date: a widget row has little room.
function ago(iso: string): string {
  const minutes = Math.floor((Date.now() - Date.parse(iso)) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)}h`;
  if (minutes < 7 * 24 * 60) return `${Math.floor(minutes / (24 * 60))}d`;
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

function accessories(note: Note): Widget.Accessory[] {
  const { done, total } = note.progress ?? { done: 0, total: 0 };
  return [
    ...(total > 0
      ? [{ icon: Icon.CheckList, text: `${done}/${total}`, tooltip: "Checklist" }]
      : []),
    {
      text: ago(note.updated_at),
      tooltip: `Updated ${new Date(note.updated_at).toLocaleString()}`,
    },
  ];
}

// What the card says when it has no notes to show: an error only matters when there is no cached list to fall back on.
function emptyState(source: Source, tag: string, error: unknown): Widget.EmptyState.Props {
  if (needsToken(error)) return { title: "Signed out", subtitle: "Sign in from Search Notes" };
  if (error) {
    const { title, message } = describeError(error);
    return { title, subtitle: message };
  }
  if (source === "pinned")
    return { title: "No pinned notes", subtitle: "Pin a note in the scratchpad to see it here" };
  if (source === "tag" && !tag)
    return { title: "Choose a tag", subtitle: "Configure Widget to set the tag to show" };
  if (source === "tag") return { title: `No notes tagged #${tag}` };
  return { title: "No notes yet" };
}

// A note's own actions: the first, opening it in Raycast, runs on clicking it. `onUnpin` only when the widget shows the pins.
function NoteActions({ note, onUnpin }: { note: Note; onUnpin?: (note: Note) => Promise<void> }) {
  return (
    <>
      <Action
        title="Open in Raycast"
        icon={Icon.AppWindowSidebarLeft}
        onAction={() =>
          launchCommand({
            name: "search-notes",
            type: LaunchType.UserInitiated,
            context: { noteId: note.id },
          })
        }
      />
      <Action.OpenInBrowser title="Open in Browser" url={noteUrl(note.id)} />
      <Action.CopyToClipboard title="Copy Link" content={noteUrl(note.id)} />
      <Action.CopyToClipboard title="Copy ID" content={note.id} />
      {onUnpin && <Action title="Unpin" icon={Icon.PinDisabled} onAction={() => onUnpin(note)} />}
    </>
  );
}

// Push isn't allowed in a widget: these open the extension's commands instead.
function CardActions() {
  return (
    <ActionPanel.Section>
      <Action
        title="New Note"
        icon={Icon.Plus}
        onAction={() => launchCommand({ name: "create-note", type: LaunchType.UserInitiated })}
      />
      <Action
        title="Search Notes"
        icon={Icon.MagnifyingGlass}
        onAction={() => launchCommand({ name: "search-notes", type: LaunchType.UserInitiated })}
      />
    </ActionPanel.Section>
  );
}

const needsToken = (error: unknown) => error instanceof ScratchpadError && error.status === 401;

export default function Notes() {
  const prefs = getPreferenceValues<Preferences.Widgets.Notes>();
  const source: Source = prefs.source ?? "recent";
  const tag = cleanTag(prefs.tag);
  const count = Number(prefs.count) || 3;

  // A widget can't show a toast during a refresh: errors go to the empty state instead.
  const { data, isLoading, error, mutate } = useCachedPromise(
    loadNotes,
    [account(), source, tag, count],
    {
      onError: () => {},
    },
  );
  // Signed out, the notes kept from before are no longer this person's to see.
  const notes = needsToken(error) ? [] : (data ?? []);

  // The note leaves the card at once, and comes back if the server refuses; the refetch brings the next pin in.
  async function unpin(note: Note) {
    try {
      await mutate(unpinNote(note.id), {
        optimisticUpdate: (current) => (current ?? []).filter((n) => n.id !== note.id),
      });
    } catch (e) {
      await showToast({ style: Toast.Style.Failure, ...describeError(e) });
    }
  }
  const onUnpin = source === "pinned" ? unpin : undefined;

  // Signed out, the card's first action signs in: the widget can't show the consent screen itself.
  const cardActions = (
    <ActionPanel>
      {needsToken(error) && (
        <Action
          title="Sign in"
          icon={Icon.Person}
          onAction={() => launchCommand({ name: "search-notes", type: LaunchType.UserInitiated })}
        />
      )}
      {needsToken(error) && (
        <Action
          title="Open Extension Preferences"
          icon={Icon.Gear}
          onAction={openExtensionPreferences}
        />
      )}
      <CardActions />
    </ActionPanel>
  );

  // One note: a status card, whose title and text under it use the card's height, where a row would take one line.
  if (count === 1) {
    const note = notes[0];
    if (!note)
      return (
        <Widget.Status
          isLoading={isLoading}
          actions={cardActions}
          {...emptyState(source, tag, error)}
        />
      );
    const { done, total } = note.progress ?? { done: 0, total: 0 };
    const meta = [ago(note.updated_at), ...(total > 0 ? [`${done}/${total} done`] : [])].join(
      " · ",
    );
    const preview = notePreview(note.body, 280, note.title);
    return (
      <Widget.Status
        isLoading={isLoading}
        title={note.title || "Untitled"}
        subtitle={preview ? `${meta} · ${preview}` : meta}
        actions={
          <ActionPanel>
            <NoteActions note={note} onUnpin={onUnpin} />
            <CardActions />
          </ActionPanel>
        }
      />
    );
  }

  return (
    <Widget.List layout="rows" isLoading={isLoading} actions={cardActions}>
      {notes.length === 0 && <Widget.EmptyState {...emptyState(source, tag, error)} />}
      {notes.map((note) => (
        <Widget.List.Item
          key={note.id}
          id={note.id}
          icon={source === "pinned" ? Icon.Pin : Icon.Document}
          title={note.title || "Untitled"}
          subtitle={notePreview(note.body, 140, note.title)}
          accessories={accessories(note)}
          actions={
            <ActionPanel>
              <NoteActions note={note} onUnpin={onUnpin} />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
