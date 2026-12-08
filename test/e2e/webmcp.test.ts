// Trial (#90): the PWA as a WebMCP client. A browser's agent gets ui-sdk's three tools (snapshot,
// query, act) from the page; what it does goes through the same HTTP API, credited to it.
import { expect, test } from "bun:test";

import { describeE2E, eventually, useApp } from "@test/e2e/support";
import type { Page } from "playwright-core";

type Tool = { execute: (input: object) => Promise<unknown> };

/** A page whose browser offers WebMCP, as a mock that keeps the tools the page registers. */
async function withWebMcp(app: ReturnType<typeof useApp>, path: string) {
  const page = await (await app.context(1280)).newPage();
  await page.addInitScript(() => {
    const tools = new Map<string, unknown>();
    Object.assign(window, { webmcpTools: tools });
    Object.assign(document, {
      modelContext: {
        registerTool: async (tool: { name: string }) => void tools.set(tool.name, tool),
      },
    });
  });
  await page.goto(path);
  await page.waitForFunction(
    () => (window as unknown as { webmcpTools: Map<string, unknown> }).webmcpTools.size === 3,
  );
  return page;
}

const call = (page: Page, name: string, input: object) =>
  page.evaluate(
    ([tool, args]) =>
      (window as unknown as { webmcpTools: Map<string, Tool> }).webmcpTools
        .get(tool)!
        .execute(args),
    [name, input] as const,
  ) as Promise<{ ok?: boolean; error?: { message: string } } & unknown[]>;

describeE2E("webmcp (prototype)", () => {
  const app = useApp();
  const log = async (id: string) =>
    (
      (await (await fetch(new URL(`/api/activity?target=${id}`, app.server.url))).json()) as {
        author: string;
        action: string;
      }[]
    ).map((e) => `${e.author} ${e.action}`);

  test("an agent in the browser pins a note through its menu, credited to it", async () => {
    const note = await app.api.create({ title: "Pinned by the browser", body: "x" });
    const page = await withWebMcp(app, "/");
    await page.getByRole("button", { name: "Pinned by the browser" }).first().waitFor();

    const seen = await call(page, "snapshot", {});
    expect(seen).toContainEqual(
      expect.objectContaining({ component: "menu", label: 'Options for "Pinned by the browser"' }),
    );
    const done = await call(page, "act", {
      steps: [{ ref: 'Options for "Pinned by the browser"', action: "press", args: ["Pin"] }],
    });
    expect(done.ok).toBe(true);
    await eventually(async () => expect(await log(note.id)).toContain("browser-agent note.pin"));
  });

  test("deleting asks the person, and their no stops the agent", async () => {
    const note = await app.api.create({ title: "Kept by the person", body: "x" });
    const page = await withWebMcp(app, "/");
    await page.getByRole("button", { name: "Kept by the person" }).first().waitFor();
    const asked: string[] = [];
    page.on("dialog", (d) => {
      asked.push(d.message());
      void d.dismiss();
    });
    const done = await call(page, "act", {
      steps: [{ ref: 'Options for "Kept by the person"', action: "press", args: ["Delete"] }],
    });
    expect(done.ok).toBe(false);
    expect(asked).toEqual(['Delete "Kept by the person"']);
    expect((await app.api.get(note.id)).title).toBe("Kept by the person");
  });

  test("an agent filters Activity by setting its controls", async () => {
    await app.api.create({ title: "By an agent", body: "x" });
    const page = await withWebMcp(app, "/activity");
    await page.getByRole("radiogroup", { name: "Who" }).waitFor();
    const done = await call(page, "act", {
      steps: [{ ref: "Who", action: "setValue", args: ["human"] }],
    });
    expect(done.ok).toBe(true);
    expect(await page.getByRole("radio", { name: "Me" }).getAttribute("aria-checked")).toBe("true");
  });
});
