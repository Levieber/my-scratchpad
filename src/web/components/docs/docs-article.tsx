import type { DocsPage } from "@/shared/docs";
import { NoteMarkdown } from "@/web/components/editor/note-markdown";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/web/components/shell/tabs";
import { t } from "@/web/lib/lang";

const PROSE = "text-base/relaxed wrap-anywhere";

/**
 * A documentation page: how to do it with the app's controls, with writing it by hand one tab
 * away. What has no control yet says so above the only part it has.
 */
export function DocsArticle({ page }: { page: DocsPage }) {
  const { app, advanced, controls, summary } = page;
  return (
    <article className="flex flex-col gap-4 rounded-lg border border-border bg-card p-5 max-wide:p-4">
      <p className="wrap-anywhere text-muted-foreground">{summary}</p>
      {!advanced || !controls ? (
        <div className={PROSE}>
          <NoteMarkdown body={[app, advanced].filter(Boolean).join("\n\n")} />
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
            <NoteMarkdown body={advanced} />
          </TabsContent>
        </Tabs>
      )}
    </article>
  );
}
