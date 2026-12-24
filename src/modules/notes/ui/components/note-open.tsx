import type { Note } from "@/app/ui/helpers/api";
import { openNote } from "@/modules/editor/ui/hooks/editor.hook";
import { useLayoutSettings } from "@/modules/views/ui/components/layout-settings";
import { mergeProps, type RenderComponentProps, useRender } from "@/shared/ui/components/render";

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
              void openNote(note.id);
            },
          }
        : {},
      props,
    ),
  });
}
