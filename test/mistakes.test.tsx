import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";

import { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { type Client, type Mistake, MISTAKES } from "@test/mistakes";
import { ROOT, spawnEnv, type TestServer, testServer } from "@test/support";
import { renderToStaticMarkup } from "react-dom/server";

import type { PlaygroundResult } from "@/shared/playground";

globalThis.location ??= { origin: "http://pad.test" } as Location;
const { WriteComponentErrors } = await import("@/web/components/editor/write-component-errors");

let server: TestServer;
let mcp: McpClient;
let env: Record<string, string>;

beforeAll(async () => {
  server = await testServer();
  env = spawnEnv({ PAD_URL: server.url.origin, PAD_TOKEN: "", XDG_CONFIG_HOME: "/nonexistent" });
  mcp = new McpClient({ name: "mistakes", version: "0" });
  await mcp.connect(
    new StdioClientTransport({ command: "bun", args: [join(ROOT, "src", "mcp.ts")], env }),
  );
});

afterAll(async () => {
  await mcp.close();
  await server.stop();
});

/** The problems found in a text, as each client answers them. */
const ask: Record<Client, (mistake: Mistake) => Promise<void>> = {
  api: async ({ body, says }) => {
    const res = await fetch(new URL("/api/playground", server.url), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ body }),
    });
    const { problems } = (await res.json()) as PlaygroundResult;
    expect(problems).toContainEqual(expect.objectContaining(says));
  },
  mcp: async ({ body, says }) => {
    const { structuredContent } = await mcp.callTool({
      name: "scratchpad_try",
      arguments: { body },
    });
    const { problems } = structuredContent as PlaygroundResult;
    expect(problems).toContainEqual(expect.objectContaining(says));
  },
  pad: async ({ body, says }) => {
    const run = Bun.spawn(["bun", join(ROOT, "src", "cli.ts"), "try", body], {
      env,
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
    });
    const [out, code] = await Promise.all([new Response(run.stdout).text(), run.exited]);
    expect(out).toContain(`line ${says.line}, `);
    expect(out).toContain(says.message);
    expect(code).toBe(1);
  },
  app: async ({ body, says }) => {
    // What is written by hand is told in English in every language of the app, and said to be.
    const told = Bun.escapeHTML(says.message).replaceAll("&#39;", "&#x27;");
    expect(renderToStaticMarkup(<WriteComponentErrors value={body} />)).toMatch(
      new RegExp(`<p lang="en".*?\\(line ${says.line}\\):</strong> <span>${RegExp.escape(told)}<`),
    );
  },
  raycast: () => Promise.reject(new Error("no row says Raycast tells anything yet")),
};

describe.each(MISTAKES.map((mistake) => [mistake.what, mistake] as const))("%s", (_, mistake) => {
  for (const [client, answer] of Object.entries(mistake.clients) as [
    Client,
    Mistake["clients"][Client],
  ][])
    if (answer === "told") test(`${client} tells it`, () => ask[client](mistake));
});
