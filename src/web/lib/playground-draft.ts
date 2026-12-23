// What is being tried out in the documentation's playground: kept while the app is open, so a look
// at another page doesn't lose it, and never stored.
import { COMPONENT_DOCS, type ComponentExample, SAMPLES_DAY } from "@/shared/components";
import { type PlaygroundInput, readSample, type SampleNote } from "@/shared/playground";
import { Store } from "@/web/lib/store";

export type PlaygroundDraft = {
  /** A sample note a line, as `readSample` reads it. */
  samples: string;
  body: string;
  query: string;
  /** The day it runs as if it were; empty for the current one. */
  today: string;
};

const sampleLine = ({ title, tags = [] }: SampleNote) =>
  [title, ...tags.map((tag) => `#${tag}`)].join(" ");

/** A documented example as a draft, on the day its samples are written for. */
export const draftOf = ({ block, sample_data: samples = [] }: ComponentExample) => ({
  samples: samples.map(sampleLine).join("\n"),
  body: block,
  query: "",
  today: SAMPLES_DAY,
});

const FIRST = COMPONENT_DOCS.find((doc) => doc.name === "pad-total")!.examples[0]!;

export const playgroundDraft = new Store<PlaygroundDraft>(draftOf(FIRST));

const lines = (samples: string) => samples.split("\n").filter((line) => line.trim());

/** The first line that is tags alone, from 1: a note is named by its title. */
export const untitledLine = (samples: string) =>
  samples.split("\n").findIndex((line) => line.trim() && !readSample(line).title) + 1;

export const inputOf = ({ samples, body, query, today }: PlaygroundDraft) =>
  ({
    body,
    ...(query.trim() && { query }),
    ...(today && { today }),
    notes: lines(samples).map(readSample),
  }) satisfies PlaygroundInput;
