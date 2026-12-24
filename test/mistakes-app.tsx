import { QueryClientProvider } from "@tanstack/react-query";
// What the app shows of each mistake, in the language given, as JSON: the app chooses its language
// once as it loads, so each language needs a process of its own.
import type { Shown } from "@test/mistakes";
import { renderToStaticMarkup } from "react-dom/server";

const [lang = "en"] = Bun.argv.slice(2);
Object.assign(globalThis, {
  location: { origin: "http://pad.test" },
  localStorage: { getItem: (key: string) => (key === "pad-lang" ? lang : null), setItem() {} },
});
const { WriteComponentErrors } =
  await import("@/modules/editor/ui/components/write-component-errors");
const { NoteSchedule } = await import("@/modules/editor/ui/components/note-schedule");
const { QueryProblems } = await import("@/modules/search/ui/components/query-problems");
const { keys, queryClient } = await import("@/app/ui/helpers/queries");

const { answerOf } = await import("@/shared/ui/helpers/api-error");

const { notes, rules, queries, refusals } = (await Bun.stdin.json()) as Shown;
queryClient.setQueryData(keys.recurring, rules);
const drawn = notes.map((note, i) =>
  renderToStaticMarkup(
    <QueryClientProvider client={queryClient}>
      <NoteSchedule id={note.id} tags={note.tags} />
      <WriteComponentErrors value={note.body} />
      <QueryProblems q={queries[i]!} />
    </QueryClientProvider>,
  ),
);
const worded = await Promise.all(
  refusals.map(({ status, body }) =>
    answerOf(Response.json(body, { status })).catch((e: Error) => e.message),
  ),
);
await Bun.write(Bun.stdout, JSON.stringify({ drawn, worded }));
process.exit(0);
