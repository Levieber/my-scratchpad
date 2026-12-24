import type { ReactNode } from "react";

import type { ComponentPreview } from "@/modules/blocks/domain/components";
import type { DocsPage } from "@/modules/docs/domain/docs";
import { DocsExample } from "@/modules/docs/ui/components/docs-example";
import { useComponentPreviews } from "@/modules/docs/ui/hooks/docs.hook";
import { NoteMarkdown } from "@/modules/editor/ui/components/note-markdown";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/ui/components/controls/tabs";
import { t } from "@/shared/ui/helpers/lang";

/** A page's text, with each example a component has previews for shown live beside its source. */
function DocsText({ body, previews }: { body: string; previews: readonly ComponentPreview[] }) {
  const parts: ReactNode[] = [];
  let rest = body;
  for (const preview of previews) {
    const source = `\`\`\`\`markdown\n${preview.block}\n\`\`\`\``;
    const at = rest.indexOf(source);
    if (at === -1) continue;
    parts.push(
      <NoteMarkdown key={`text-${parts.length}`} body={rest.slice(0, at)} />,
      <DocsExample key={preview.block} preview={preview} />,
    );
    rest = rest.slice(at + source.length);
  }
  return (
    <>
      {parts}
      <NoteMarkdown body={rest} />
    </>
  );
}

const PROSE = "text-base/relaxed wrap-anywhere";

/**
 * A documentation page: how to do it with the app's controls, with writing it by hand one tab
 * away. What has no control yet says so above the only part it has.
 */
export function DocsArticle({ page }: { page: DocsPage }) {
  const { app, advanced, controls, summary } = page;
  // Its source is there at once; the preview joins it when read.
  const previews = useComponentPreviews(page.name, page.group === "components") ?? [];
  return (
    <article className="flex flex-col gap-4 rounded-lg border border-border bg-card p-5 max-wide:p-4">
      <div className="wrap-anywhere text-muted-foreground">
        <NoteMarkdown body={summary} />
      </div>
      {!advanced || !controls ? (
        <div className={PROSE}>
          <DocsText body={[app, advanced].filter(Boolean).join("\n\n")} previews={previews} />
        </div>
      ) : (
        <Tabs defaultValue="app">
          <TabsList>
            <TabsTrigger value="app">{t.docs.app}</TabsTrigger>
            <TabsTrigger value="advanced">{t.docs.advanced}</TabsTrigger>
          </TabsList>
          <TabsContent value="app" className={PROSE}>
            <NoteMarkdown body={app} />
          </TabsContent>
          <TabsContent value="advanced" className={PROSE}>
            <DocsText body={advanced} previews={previews} />
          </TabsContent>
        </Tabs>
      )}
    </article>
  );
}
