// Note components from the shared registry: TOML syntax, fields and canonical examples.
import * as Argument from "effect/cli/Argument";
import * as Command from "effect/cli/Command";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { out, reported } from "@/cli/root";
import { Client } from "@/client/client";
import { formatComponentsMarkdown } from "@/modules/blocks/domain/components";

export const components = Command.make(
  "components",
  {
    name: Argument.String("name").pipe(
      Argument.withDescription("Only this component, such as pad-view"),
      Argument.optional,
    ),
  },
  Effect.fn(function* ({ name }) {
    const client = yield* Client;
    const catalog = yield* Option.match(name, {
      onNone: client.components,
      onSome: client.component,
    });
    yield* out(catalog, () => formatComponentsMarkdown(catalog));
  }, reported),
).pipe(
  Command.withDescription("List note components (TOML fields, canonical examples and sample data)"),
);
