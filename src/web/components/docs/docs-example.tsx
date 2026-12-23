import { CopyIcon, FlaskConicalIcon } from "lucide-react";
import { useMemo } from "react";

import { COMPONENT_DOCS, type ComponentPreview } from "@/shared/components";
import { NoteMarkdown } from "@/web/components/editor/note-markdown";
import { renderLiveComponent, renderSharedComponent } from "@/web/components/notes/note-components";
import { NoteInputsContext } from "@/web/components/notes/note-inputs";
import { Button } from "@/web/components/shell/button";
import { SectionLabel } from "@/web/components/shell/section-label";
import { copyExample, tryExample } from "@/web/hooks/docs.hook";
import { t } from "@/web/lib/lang";

// A field is drawn as in a note one can edit; `inert` keeps it from being typed in.
const INPUTS = { inputs: [], set: () => false };

/** An example as it is written, to copy, beside what it shows with its sample notes. */
export function DocsExample({ preview: { block, note } }: { preview: ComponentPreview }) {
  const render = useMemo(
    () => (note ? renderSharedComponent(note) : renderLiveComponent(true, "example")),
    [note],
  );
  const example = COMPONENT_DOCS.flatMap((doc) => doc.examples).find((e) => e.block === block);
  return (
    <div className="my-3 grid grid-cols-[repeat(auto-fit,minmax(min(20rem,100%),1fr))] gap-4">
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex min-h-7 items-center justify-between gap-2">
          <SectionLabel>{t.docs.written}</SectionLabel>
          <div className="flex gap-1.5">
            {example && (
              <Button variant="outline" size="xs" onClick={() => tryExample(example)}>
                <FlaskConicalIcon />
                {t.docs.playground.tryIt}
              </Button>
            )}
            <Button variant="outline" size="xs" onClick={() => void copyExample(block)}>
              <CopyIcon />
              {t.common.copy}
            </Button>
          </div>
        </div>
        <NoteMarkdown body={`\`\`\`\`markdown\n${block}\n\`\`\`\``} />
      </div>
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex min-h-7 items-center">
          <SectionLabel>{t.docs.shown}</SectionLabel>
        </div>
        {/* To look at: its notes are samples with no page of their own, and a form has no note to
            write to. The text beside it says the same to a screen reader. */}
        <div data-slot="pad-docs-preview" inert className="min-w-0 overflow-x-auto">
          <NoteInputsContext.Provider value={INPUTS}>
            <NoteMarkdown body={note?.body ?? block} renderComponent={render} />
          </NoteInputsContext.Provider>
        </div>
      </div>
    </div>
  );
}
