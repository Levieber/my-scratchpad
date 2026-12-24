// The app's own documentation, searched and read in the terminal.
import * as Argument from "effect/cli/Argument";
import * as Command from "effect/cli/Command";
import * as Flag from "effect/cli/Flag";
import * as Effect from "effect/Effect";

import { words } from "@/cli/flags";
import { out, reported } from "@/cli/root";
import { Client } from "@/client/client";
import { DOCS_LANGS, formatDocsPage } from "@/modules/docs/domain/docs";
import type { Lang } from "@/shared/i18n";

const lang = Flag.Literals("lang", DOCS_LANGS).pipe(
  Flag.withDescription("The language to read in"),
  Flag.withDefault("en" as const),
);

const list = Effect.fn(function* (q: string, language: Lang) {
  const pages = yield* (yield* Client).docs({ q, lang: language });
  yield* out(
    pages,
    () => pages.map((p) => `${p.name}  ${p.title}: ${p.summary}`).join("\n") || "(no pages)",
  );
}, reported);

export const docs = Command.make("docs", { lang }, (a) => list("", a.lang)).pipe(
  Command.withDescription("List, search or read the documentation"),
  Command.withSubcommands([
    Command.make("search", { words: words("words"), lang }, (a) =>
      list(a.words.join(" "), a.lang),
    ).pipe(Command.withDescription("List the pages holding every word")),
    Command.make(
      "show",
      {
        name: Argument.String("name").pipe(Argument.withDescription("As `pad docs` lists it")),
        lang,
      },
      Effect.fn(function* (a) {
        const page = yield* (yield* Client).docsPage(a.name, a.lang);
        yield* out(page, () => formatDocsPage(page));
      }, reported),
    ).pipe(Command.withDescription("Read a page, how to write it by hand first")),
  ]),
);
