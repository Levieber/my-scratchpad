import { useLayoutSettings } from "@/web/components/notes/layout-settings";
import { mergeProps, type RenderComponentProps, useRender } from "@/web/components/shell/render";
import { openNote } from "@/web/hooks/editor.hook";
import { toNotes } from "@/web/hooks/show-notes.hook";
import type { Note } from "@/web/lib/api";

/**
 * What opens a note in a layout: a button opening it in the editor, or on a shared note's page a
 * link to the note's own page.
 */
export function NoteOpen({
  note,
  render,
  ...props
}: RenderComponentProps<"button"> & { note: Note }) {
  const settings = useLayoutSettings();
  return useRender({
    defaultTagName: "button",
    render: settings.editable
      ? render
      : ({ children, ...linkProps }) => (
          <a {...linkProps} href={settings.link(note)}>
            {children}
          </a>
        ),
    props: mergeProps<"button">(
      settings.editable
        ? {
            type: "button",
            onClick: () => {
              toNotes();
              void openNote(note.id);
            },
          }
        : {},
      props,
    ),
  });
}
