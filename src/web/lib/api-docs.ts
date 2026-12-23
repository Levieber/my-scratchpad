// The API's calls about the app's own documentation, in the language it is shown in.
import type { ComponentPreview } from "@/shared/components";
import type { DocsEntry, DocsPage } from "@/shared/docs";
import type { PlaygroundInput, PlaygroundResult } from "@/shared/playground";
import { params } from "@/web/lib/api-query";
import { lang } from "@/web/lib/lang";

type Send = <T>(method: string, path: string, body?: unknown) => Promise<T>;

export const docsApi = (req: Send) => ({
  docs: (q: string) => req<DocsEntry[]>("GET", `/api/docs?${params({ q, lang })}`),
  componentPreviews: (name: string) =>
    req<ComponentPreview[]>("GET", `/api/components/${encodeURIComponent(name)}/previews`),
  /** Nothing is stored: it reads what the samples show. */
  playground: (input: PlaygroundInput, tz: string | undefined) =>
    req<PlaygroundResult>("POST", `/api/playground?${params({ tz })}`, input),
  docsPage: (name: string) =>
    req<DocsPage>("GET", `/api/docs/${encodeURIComponent(name)}?${params({ lang })}`),
});
