import { CopyIcon, FlaskConicalIcon } from "lucide-react";
import { useMemo } from "react";

import { COMPONENT_DOCS, type ComponentPreview } from "@/modules/blocks/domain/components";
import { DocsShown } from "@/web/components/docs/docs-shown";
import { NoteMarkdown } from "@/web/components/editor/note-markdown";
import { renderLiveComponent, renderSharedComponent } from "@/web/components/notes/note-components";
import { Button } from "@/web/components/shell/button";
import { SectionLabel } from "@/web/components/shell/section-label";
import { copyExample, tryExample } from "@/web/hooks/docs.hook";
import { t } from "@/web/lib/lang";

/**
 * An example as it is written, to copy, with what it shows from its sample notes: beside it where
 * each half has the room a table with a few properties takes, else below.
 */
export function DocsExample({ preview: { block, note } }: { preview: ComponentPreview }) {
  const render = useMemo(
    () => (note ? renderSharedComponent(note) : renderLiveComponent(true, "example")),
    [note],
  );
  const example = COMPONENT_DOCS.flatMap((doc) => doc.examples).find((e) => e.block === block);
  return (
    <div className="my-3 grid grid-cols-[repeat(auto-fit,minmax(min(38rem,100%),1fr))] gap-4">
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
        <DocsShown slot="pad-docs-preview">
          <NoteMarkdown body={note?.body ?? block} renderComponent={render} />
        </DocsShown>
      </div>
    </div>
  );
}
