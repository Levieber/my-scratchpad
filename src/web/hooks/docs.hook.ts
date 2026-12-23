import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { type ComponentExample, componentsInBody, leafComponents } from "@/shared/components";
import { PLAYGROUND } from "@/shared/pages";
import { overLimit } from "@/shared/playground";
import { deviceTimeZone } from "@/shared/properties";
import { openDoc } from "@/web/hooks/route.hook";
import { useStore } from "@/web/hooks/store.hook";
import { api, unlessGone } from "@/web/lib/api";
import { explain } from "@/web/lib/api-error";
import { t } from "@/web/lib/lang";
import {
  draftOf,
  inputOf,
  isUntitled,
  type PlaygroundDraft,
  playgroundDraft,
} from "@/web/lib/playground-draft";
import { keys } from "@/web/lib/queries";
import { chosenTimeZone } from "@/web/lib/time-zone";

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

/** `value` once it has stopped changing for a moment, so a run waits for a pause in the typing. */
function useSettled<T>(value: T): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), 300);
    return () => clearTimeout(timer);
  }, [value]);
  return settled;
}

/** What the draft shows and finds, with the last answer until the next; undefined before the first. */
export function usePlayground(draft: PlaygroundDraft) {
  const settled = useSettled(draft);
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
