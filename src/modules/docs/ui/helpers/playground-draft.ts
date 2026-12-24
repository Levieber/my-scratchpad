// What is being tried out in the documentation's playground: kept while the app is open, so a look
// at another page doesn't lose it, and never stored.
import {
  COMPONENT_DOCS,
  type ComponentExample,
  SAMPLES_DAY,
} from "@/modules/blocks/domain/components";
import type { PlaygroundInput, SampleNote } from "@/modules/docs/domain/playground";
import { Store } from "@/shared/ui/helpers/store";

export type SampleDraft = {
  /** Tells its inputs apart from the others' while notes come and go. */
  id: number;
  title: string;
  /** As typed: `#spent #amount:brl120`, the `#` optional. */
  tags: string;
};

export type PlaygroundDraft = {
  samples: readonly SampleDraft[];
  body: string;
  query: string;
  /** The day it runs as if it were; empty for the current one. */
  today: string;
};

let lastId = 0;

export const newSample = ({ title, tags = [] }: SampleNote = { title: "" }): SampleDraft => ({
  id: ++lastId,
  title,
  tags: tags.map((tag) => `#${tag}`).join(" "),
});

/** A documented example as a draft, on the day its samples are written for. */
export const draftOf = ({ block, sample_data: samples = [] }: ComponentExample) => ({
  samples: samples.map(newSample),
  body: block,
  query: "",
  today: SAMPLES_DAY,
});

const FIRST = COMPONENT_DOCS.find((doc) => doc.name === "pad-total")!.examples[0]!;

export const playgroundDraft = new Store<PlaygroundDraft>(draftOf(FIRST));

/** Whether it has tags and no title, which is what names a note; one with neither isn't written yet. */
export const isUntitled = ({ title, tags }: SampleDraft) => !title.trim() && tags.trim() !== "";

const noteOf = ({ title, tags }: SampleDraft): SampleNote => ({
  title: title.trim(),
  tags: tags.split(/\s+/).flatMap((tag) => tag.replace(/^#/, "") || []),
});

export const inputOf = ({ samples, body, query, today }: PlaygroundDraft) =>
  ({
    body,
    ...(query.trim() && { query }),
    ...(today && { today }),
    notes: samples.filter(({ title }) => title.trim()).map(noteOf),
  }) satisfies PlaygroundInput;
