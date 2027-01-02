// `pad show` for a part of a note, as a script reads it: the text alone on stdout.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { join } from "node:path";

import { finished } from "@test/cli/support";
import { apiOn, ROOT, spawnEnv, type TestServer, testServer } from "@test/support";

import type { Note } from "@/shared/domain/domain";

const BODY = "# Trip\nintro\n## Bags\nsocks\n## Bags\nhats";
let server: TestServer;
let id: string;
let plain: string;

const padAt = (url: string, ...args: string[]) =>
  finished(
    Bun.spawn([process.execPath, join(ROOT, "src/cli.ts"), "show", ...args], {
      env: spawnEnv({ PAD_URL: url, XDG_CONFIG_HOME: "/nonexistent" }),
      stdout: "pipe",
      stderr: "pipe",
    }),
  );
const show = (...args: string[]) => padAt(server.url.origin, ...args);

beforeAll(async () => {
  server = await testServer();
  const make = async (body: string) =>
    ((await apiOn(server.url)("POST", "/api/notes", { body })) as Note).id;
  id = await make(BODY);
  plain = await make("no headings\nhere");
});
afterAll(() => server.stop());

test("the outline has a line for each section, whose name --section takes", async () => {
  const [outline, section, lines, json] = await Promise.all([
    show(id, "--outline"),
    show(id, "--section", "bags (2)"),
    show(id, "--lines", "2-3"),
    show(id, "--lines", "4", "--json"),
  ]);
  expect([outline.code, outline.err]).toEqual([0, ""]);
  expect(outline.out.split("\n")).toEqual([
    "1-6  39 chars  Trip",
    "3-4  13 chars    Bags (1)",
    "5-6  12 chars    Bags (2)",
  ]);
  expect(section.raw).toBe("## Bags\nhats\n");
  expect(lines.raw).toBe("intro\n## Bags\n");
  expect(JSON.parse(json.out)).toMatchObject({ id, part: "socks", from_line: 4 });
});

test("a note without headings prints nothing on stdout, and says how to read it", async () => {
  const [outline, json] = await Promise.all([
    show(plain, "--outline"),
    show(plain, "--outline", "--json"),
  ]);
  expect(outline).toMatchObject({
    code: 0,
    raw: "",
    err: expect.stringContaining("--lines"),
  });
  expect(JSON.parse(json.out).sections).toEqual([]);
});

test("what can't be read exits 1 with nothing on stdout, never the whole note", async () => {
  const cases = [
    [["--section", "Shoes"], '"Shoes": pad show'],
    [["--section", "Bags"], "More than one section"],
    [["--section", ""], "need a value"],
    [["--lines", "9"], "ends at line 6"],
    [["--lines", "2", "--section", "Trip"], "can't go with"],
    [["--outline", "--body"], "can't go with"],
    [["--outline", "--rev", "1"], "--rev"],
  ] as const;
  const answers = await Promise.all(
    cases.map(async ([args, told]) => ({ args, told, ...(await show(id, ...args)) })),
  );
  for (const { args, told, code, raw, err } of answers) {
    expect([args, code, raw]).toEqual([args, 1, ""]);
    expect(err).toContain(told);
  }
});

test("a server from before notes were read in parts is named as older", async () => {
  using older = Bun.serve({
    port: 0,
    fetch: () => Response.json({ error: "notFound", message: "No such endpoint" }, { status: 404 }),
  });
  const { code, err } = await padAt(older.url.origin, id, "--outline");
  expect(code).toBe(1);
  expect(err).toContain("server is older");
});

test("--link prints the note a [[link]] opens, and takes what an id does", async () => {
  const symbols = (await apiOn(server.url)("POST", "/api/notes", {
    title: "???",
    body: "first\nsecond",
  })) as Note;
  const [body, line, byId] = await Promise.all([
    show("--link", "???", "--body"),
    show("--link", "???", "--lines", "2"),
    show("--link", symbols.id, "--json"),
  ]);
  expect(body).toMatchObject({ code: 0, raw: "first\nsecond\n", err: "" });
  expect(line.raw).toBe("second\n");
  expect(JSON.parse(byId.out).id).toBe(symbols.id);
});

test("a link that names no note, and both or neither of an id and --link, exit 1 with nothing on stdout", async () => {
  const cases = [
    [["--link", "Nobody"], 'No note has the id or title "Nobody"'],
    [[id, "--link", "Trip"], "Name one note"],
    [[], "Name one note"],
    [["--link", " "], "Name one note"],
  ] as const;
  const results = await Promise.all(cases.map(([args]) => show(...args)));
  for (const [i, [args, said]] of cases.entries()) {
    expect([args, results[i]!.code, results[i]!.raw]).toEqual([args, 1, ""]);
    expect(results[i]!.err).toContain(said);
  }
});

test("an older server, which doesn't say what a link opens, is never guessed for", async () => {
  const page = (noteId: string) => ({ id: noteId, title: "Twin" });
  const older = Bun.serve({
    port: 0,
    fetch: (req) => {
      const { pathname, searchParams } = new URL(req.url);
      if (pathname !== "/api/notes/named") return Response.json({ id: "a", body: "only one" });
      const byTitle = searchParams.get("name") === "Twin" ? [page("a"), page("b")] : [page("a")];
      return Response.json({ byId: null, byTitle });
    },
  });
  try {
    const [several, one] = await Promise.all([
      padAt(older.url.origin, "--link", "Twin"),
      padAt(older.url.origin, "--link", "Single", "--body"),
    ]);
    expect(several).toMatchObject({ code: 1, raw: "" });
    expect(several.err).toContain("Several notes are titled “Twin”");
    expect(one).toMatchObject({ code: 0, raw: "only one\n" });
  } finally {
    await older.stop(true);
  }
});
