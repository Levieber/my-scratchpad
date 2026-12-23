import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";

import { api, unlessGone } from "@/web/lib/api";
import { t } from "@/web/lib/lang";
import { keys } from "@/web/lib/queries";

/** The documentation pages holding every word of `q`; undefined until first read. */
export const useDocs = (q: string) =>
  useQuery({
    queryKey: keys.docs(q),
    queryFn: () => api.docs(q),
    placeholderData: keepPreviousData,
    // The pages are the server's build: they change with it, which reloads the app.
    staleTime: Infinity,
  }).data;

/** One documentation page; null when there is none by that name. */
export const useDocsPage = (name: string) =>
  useQuery({
    queryKey: keys.docsPage(name),
    queryFn: () => unlessGone(api.docsPage(name), null),
    staleTime: Infinity,
  }).data;

/** What each example of a component shows, for a component's page; undefined until read. */
export const useComponentPreviews = (name: string, enabled: boolean) =>
  useQuery({
    queryKey: keys.componentPreviews(name),
    queryFn: () => api.componentPreviews(name),
    enabled,
    staleTime: Infinity,
  }).data;

export async function copyExample(block: string) {
  try {
    await navigator.clipboard.writeText(block);
    toast.success(t.docs.copied);
  } catch {
    toast.error(t.docs.copyFailed);
  }
}
