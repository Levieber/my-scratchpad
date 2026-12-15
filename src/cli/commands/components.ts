// Note components from the shared registry: TOML syntax, fields and canonical examples.
import * as Command from "effect/cli/Command";
import * as Effect from "effect/Effect";

import { out, reported } from "@/cli/root";
import { Client } from "@/client/client";
import { formatComponentsMarkdown } from "@/shared/components";

export const components = Command.make(
  "components",
  {},
  Effect.fn(function* () {
    const catalog = yield* (yield* Client).components();
    yield* out(catalog, () => formatComponentsMarkdown(catalog));
  }, reported),
).pipe(
  Command.withDescription("List note components (TOML fields, canonical examples and sample data)"),
);
