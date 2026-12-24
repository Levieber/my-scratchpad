import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";

import { api, unlessGone } from "@/app/ui/helpers/api";
import { keys } from "@/app/ui/helpers/queries";
import { chosenTimeZone } from "@/app/ui/helpers/time-zone";
import { openDoc } from "@/app/ui/hooks/route.hook";
import {
  type ComponentExample,
  componentsInBody,
  leafComponents,
} from "@/modules/blocks/domain/components";
import { overLimit } from "@/modules/docs/domain/playground";
import {
  draftOf,
  inputOf,
  isUntitled,
  type PlaygroundDraft,
  playgroundDraft,
} from "@/modules/docs/ui/helpers/playground-draft";
import { deviceTimeZone } from "@/modules/properties/domain/properties";
import { PLAYGROUND } from "@/shared/domain/pages";
import { explain } from "@/shared/ui/helpers/api-error";
import { t } from "@/shared/ui/helpers/lang";
import { useSettled } from "@/shared/ui/hooks/settled.hook";
import { useStore } from "@/shared/ui/hooks/store.hook";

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

/** What the draft shows and finds, with the last answer until the next; undefined before the first. */
export function usePlayground(draft: PlaygroundDraft) {
  const settled = useSettled(draft, 300);
  const input = inputOf(settled);
  const zone = useStore(chosenTimeZone) || deviceTimeZone();
  const over = overLimit(input, () => leafComponents(componentsInBody(input.body)).length);
  const untitled = settled.samples.some(isUntitled);
  const { data, error } = useQuery({
    queryKey: keys.playground(input, zone),
    queryFn: async () => ({ body: settled.body, ...(await api.playground(input, zone)) }),
    enabled: !over && !untitled,
    placeholderData: keepPreviousData,
    staleTime: Infinity,
    // Each pause in the typing is a key of its own, seldom asked again.
    gcTime: 0,
  });
  return { result: data, over, untitled, failure: error && explain(error) };
}

/** Opens a documented example in the playground, with its sample notes. */
export function tryExample(example: ComponentExample) {
  playgroundDraft.set(draftOf(example));
  openDoc(PLAYGROUND);
}

export async function copyExample(block: string) {
  try {
    await navigator.clipboard.writeText(block);
    toast.success(t.docs.copied);
  } catch {
    toast.error(t.docs.copyFailed);
  }
}
