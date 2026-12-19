// The API with the remote MCP server on its origin, in one process: `bun src/services.ts` (Railway
// runs it compiled, /app/pad-services). The MCP routes are mounted on the API's own server, so a
// connector is given one address, and the API that signs it in is its resource's origin. They stay
// apart in code: the MCP tools are a client of the API and call it over HTTP, on loopback, with
// the connector's own token. This is the composition root, the one place that may import both
// sides (test/architecture.test.ts).
import * as BunRuntime from "@effect/platform-bun/BunRuntime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";

import { port, publicOrigin } from "@/config/env";
import { oauthRedirects } from "@/config/oauth";
import { mcpRoutes } from "@/mcp/http";
import { serve, teardown } from "@/server/serve";

const both = Effect.gen(function* () {
  const apiPort = yield* port;
  // Where people reach the API is where connectors sign in and what their resource names; locally,
  // its own address. The tools call the API on loopback whatever that is.
  const publicUrl = Option.getOrElse(
    yield* publicOrigin("PAD_PUBLIC_URL"),
    () => `http://127.0.0.1:${apiPort}`,
  );
  // A bad setting there is a defect of this start, as any other setting that stops it.
  const extraRoutes = Layer.orDie(
    mcpRoutes({
      apiUrl: `http://127.0.0.1:${apiPort}`,
      publicUrl,
      oauthRedirects: yield* oauthRedirects,
    }),
  );
  return yield* serve(extraRoutes);
});

BunRuntime.runMain(both, { teardown });
