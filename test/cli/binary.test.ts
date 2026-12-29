import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { gitHead } from "@scripts/builds";
import { pickFreePort } from "@scripts/free-port";
import { buildTarget, finished } from "@test/cli/support";
import {
  memoryBucket,
  ownerStore,
  ROOT,
  spawnEnv,
  type TestServer,
  testServer,
} from "@test/support";
import * as Effect from "effect/Effect";

import type { ActivitySession } from "@/modules/activity/domain/activity";
import { backupName, PREFIX } from "@/modules/data/server/backups";
import { shortCommit } from "@/shared/domain/build";
import type { Note } from "@/shared/domain/domain";
import { VERSION } from "@/shared/domain/version";

// `pad` as a release ships it: one trimmed AOT executable. What only breaks once
// compiled (files read from disk, lazy imports, AOT) breaks here.
const dir = mkdtempSync(join(tmpdir(), "pad-binary-"));
const pad = join(dir, "pad");
let server: TestServer;

beforeAll(async () => {
  await Promise.all([
    buildTarget("pad", pad),
    buildTarget("server", join(dir, "pad-server")),
    buildTarget("services", join(dir, "pad-services")),
  ]);
  server = await testServer();
  await server.run(Effect.flatMap(ownerStore, (s) => s.create({ title: "Binary note" })));
}, 60_000);

/** A server starting beside the rest of the suite can take many seconds on a busy machine. */
const upAt = async (url: string) => {
  const deadline = Date.now() + 25_000;
  while (Date.now() < deadline) {
    if (
      await fetch(url).then(
        (r) => r.ok,
        () => false,
      )
    )
      return;
    await Bun.sleep(20);
  }
  throw new Error(`Nothing answered at ${url}`);
};

afterAll(async () => {
  await server.stop();
  rmSync(dir, { recursive: true, force: true });
});

// Async: the test server runs in this process, so a sync spawn would block it from answering.
const run = async (args: string[], stdin = "", env: Record<string, string> = {}) => {
  const proc = Bun.spawn([pad, ...args], {
    stdin: new Blob([stdin]),
    env: spawnEnv({
      PAD_URL: server.url.origin,
      PAD_TOKEN: "",
      XDG_CONFIG_HOME: dir,
      XDG_CACHE_HOME: dir,
      ...env,
    }),
    stdout: "pipe",
    stderr: "pipe",
  });
  return finished(proc);
};

const noteOf = async (id: string) => JSON.parse((await run(["show", id, "--json"])).out) as Note;
/** `pad set <id> …flags --json`, which must succeed: the note it wrote. */
const setNote = async (id: string, flags: string[], stdin = "") => {
  const r = await run(["set", id, ...flags, "--json"], stdin);
  expect([flags, r.code, r.err]).toEqual([flags, 0, ""]);
  return JSON.parse(r.out) as Note;
};

test("its requests name the command, never its arguments, and a refusal shows the request's id", async () => {
  const since = server.logs.length;
  await run(["list", "zebra"]);
  const refused = await run(["show", "zebra"]);
  const asJson = await run(["show", "zebra", "--json"]);
  const lines = server.logs.slice(since).map((l) => l.annotations);
  expect(lines.map((l) => [l["client"], l["operation"]])).toEqual([
    ["pad", "ls"],
    ["pad", "show"],
    ["pad", "show"],
  ]);
  expect(refused.err).toBe(`pad: Note not found (request ${String(lines[1]!["requestId"])})`);
  expect(JSON.parse(asJson.err)).toEqual({
    error: "Note not found",
    code: "noteNotFound",
    request_id: lines[2]!["requestId"],
  });
  expect(JSON.stringify(server.logs.slice(since))).not.toContain("zebra");
});

describe("compiled pad", () => {
  test("runs commands against the API", async () => {
    expect((await run(["--version"])).out).toBe(`pad v${VERSION}`);
    // The server's build: run from source here, so dev.
    const status = await run(["status", "--json"]);
    expect(JSON.parse(status.out)).toMatchObject({ reachable: true, version: "dev" });
    const ls = await run(["ls"]);
    expect([ls.code, ls.out]).toEqual([0, expect.stringContaining("Binary note")]);
    expect((await run(["spaces"])).err).toBe("(no spaces)");
    const spaceCreated = JSON.parse(
      (await run(["add", "# Blog\nDrafts and outlines", "--tag", "kind:space", "--json"])).out,
    ) as Note;
    const spacesText = await run(["spaces"]);
    expect(spacesText.code).toBe(0);
    expect(spacesText.out).toContain("Blog");
    expect(spacesText.out).toContain("Drafts and outlines");
    const spacesJson = JSON.parse((await run(["spaces", "--json"])).out) as {
      id: string;
      title: string;
      note_count: number;
    }[];
    expect(spacesJson).toContainEqual(
      expect.objectContaining({ id: spaceCreated.id, title: "Blog", note_count: 0 }),
    );
    // This account is from no invite, so it has no checklist until it asks for one.
    expect((await run(["onboarding", "status"])).out).toContain("(closed:");
    const reopened = await run(["onboarding", "reopen"]);
    expect(reopened.out.split("\n")).toHaveLength(5);
    expect(reopened.out).toContain("[ ] Tick a task");
    expect(JSON.parse((await run(["onboarding", "dismiss", "--json"])).out)).toMatchObject({
      dismissed: true,
    });
    expect((await run(["templates"])).err).toBe("(no templates)");
    const template = JSON.parse(
      (
        await run([
          "add",
          "Held {{date}}",
          "--title",
          "Standup {{date}}",
          "--tag",
          "kind:template",
          "--tag",
          "daily",
          "--json",
        ])
      ).out,
    ) as Note;
    expect((await run(["templates"])).out).toBe(`${template.id}  Standup {{date}}`);
    expect((await run(["recurring"])).err).toBe("(no recurring notes)");
    expect((await run(["recurring", "run"])).err).toBe("(nothing is due)");
    const rule = JSON.parse(
      (
        await run([
          "add",
          "Rent",
          "--tag",
          "kind:template",
          "--tag",
          "every:weekly",
          "--tag",
          "next:2999-01-01",
          "--json",
        ])
      ).out,
    ) as Note;
    expect((await run(["recurring"])).out).toBe(`${rule.id}  2999-01-01  weekly  Rent`);
    expect((await run(["recurring", "skip", rule.id])).out).toContain("skipped:");
    expect((await run(["recurring"])).out).toContain("2999-01-08");
    const fromTemplate = JSON.parse(
      (await run(["add", "--template", "standup {{date}}", "--tag", "extra", "--json"])).out,
    ) as Note;
    const today = new Date().toLocaleDateString("sv");
    expect(fromTemplate).toMatchObject({
      title: `Standup ${today}`,
      body: `Held ${today}`,
      tags: ["daily", "extra"],
    });
    await run(["add", "x", "--title", "Standup {{date}}", "--tag", "kind:template"]);
    const twin = await run(["add", "--template", "standup {{date}}"]);
    expect(twin.code).not.toBe(0);
    expect(twin.err).toContain("More than one template");
    const missing = await run(["add", "--template", "nope"]);
    expect(missing.code).not.toBe(0);
    const budget = JSON.parse(
      (
        await run([
          "add",
          '```pad-form\ntitle = "what"\n[[field]]\nname = "what"\ntype = "text"\n[[field]]\nname = "amount"\ntype = "number"\n```',
          "--title",
          "Form page",
          "--json",
        ])
      ).out,
    ) as Note;
    const refused = await run(["form", budget.id, "--field", "what=Tea", "--field", "amount=x"]);
    expect([refused.code, refused.out]).toEqual([1, "amount: Enter a number, like 42.5"]);
    const submitted = await run([
      "form",
      budget.id,
      "--field",
      "what=Tea",
      "--field",
      "amount=3",
      "--json",
    ]);
    expect(JSON.parse(submitted.out)).toMatchObject({
      title: "Tea",
      parent_id: budget.id,
      tags: ["amount:3"],
    });
    const compsText = await run(["components"]);
    expect(compsText.code).toBe(0);
    expect(compsText.out).toContain("```pad-view\n");
    expect(compsText.out).toContain("```pad-stat\n");
    expect(compsText.out).toContain("```pad-row\n");
    const oneComponent = await run(["components", "pad-stat"]);
    expect(oneComponent.code).toBe(0);
    expect(oneComponent.out).toContain("### `pad-stat`");
    expect(oneComponent.out).not.toContain("### `pad-row`");
    expect((await run(["components", "pad-nothing"])).code).not.toBe(0);
    const docsPage = (await run(["docs", "show", "search"])).out;
    expect(docsPage.indexOf("by hand")).toBeLessThan(docsPage.indexOf("In the app"));
    expect((await run(["docs", "search", "chart"])).out).toStartWith("pad-chart  ");
    const block = '```pad-total\nquery = "#spent"\ntotal = "Spent = sum(amount)"\n```';
    const samples = ["--note", "Tea #spent #amount:brl3", "--note", "Bus #spent #amount:brl4"];
    const tried = await run(["try", block, "--query", "tea", ...samples]);
    expect(tried).toMatchObject({ code: 0 });
    expect(tried.out).toContain("found 1:\n  Tea");
    expect(tried.out).toContain("R$7.00");
    const wrong = await run(["try", block.replace("sum(", "sun("), ...samples]);
    expect(wrong.code).toBe(1);
    expect(wrong.out).toContain("line 3, pad-total: ");
    const compsJson = JSON.parse((await run(["components", "--json"])).out) as {
      format: string;
      components: { name: string }[];
    };
    expect(compsJson.format).toBe("toml");
    expect(compsJson.components.map((c) => c.name)).toEqual([
      "pad-view",
      "pad-stat",
      "pad-total",
      "pad-progress",
      "pad-history",
      "pad-chart",
      "pad-form",
      "pad-input",
      "pad-row",
    ]);
  }, 30_000);

  test("exports an archive, with or without history, and imports it back without changing anything", async () => {
    const file = join(dir, "export.json");
    const whole = await run(["export", file]);
    const archive = JSON.parse(readFileSync(file, "utf8"));
    expect(archive).toMatchObject({ format: "pad-export", version: 2 });
    expect(whole.out).toBe(`exported ${archive.notes.length} notes to ${file} with their history`);
    expect(archive.notes[0].revisions.length).toBeGreaterThan(0);

    const fullAgain = await run(["import", file]);
    expect([fullAgain.code, fullAgain.out]).toEqual([
      0,
      `created 0, skipped ${archive.notes.length} existing\nactivity: created 0, skipped ${archive.activity.length} existing`,
    ]);

    const bare = await run(["export", file, "--no-history"]);
    expect(bare.out).toBe(`exported ${archive.notes.length} notes to ${file}`);
    const bareArchive = JSON.parse(readFileSync(file, "utf8"));
    expect(bareArchive.notes[0]).not.toHaveProperty("revisions");
    expect(bareArchive).not.toHaveProperty("activity");

    const again = await run(["import", file]);
    expect([again.code, again.out]).toEqual([
      0,
      `created 0, skipped ${archive.notes.length} existing`,
    ]);
  });

  test("says why an item didn't import in English, whatever the machine's language", async () => {
    const file = join(dir, "bad.json");
    await Bun.write(file, JSON.stringify([{ id: "x", body: "bad id" }]));
    const imported = await run(["import", file], "", {
      LANG: "pt_BR.UTF-8",
      LC_ALL: "pt_BR.UTF-8",
    });
    expect(imported.out).toContain("note 1: id must be");
    expect(imported.code).toBe(1);
  });

  test("saves a view with its layout and lists it", async () => {
    const added = await run(["views", "add", "Todo", "#todo", "--layout", "board"]);
    expect([added.code, added.out]).toEqual([0, "saved Todo: #todo  [board]"]);
    expect((await run(["views"])).out).toBe("@Todo  #todo  [board]");
    expect((await run(["views", "add", "Bad", "x", "--layout", "calendar"])).code).not.toBe(0);
  });

  test("sets a view's layout options as a merge patch", async () => {
    const options = (name: string) =>
      run(["views", "--json"]).then(
        (r) =>
          (JSON.parse(r.out) as { name: string; options: unknown }[]).find((v) => v.name === name)
            ?.options,
      );
    const groupBy = '{"groupBy":{"by":"prefix","prefix":"stage:","columns":["idea","built"]}}';
    const added = await run([
      "views",
      "add",
      "Stages",
      "#stage:*",
      "--layout",
      "board",
      "--options",
      groupBy,
    ]);
    expect([added.code, added.out]).toEqual([0, "saved Stages: #stage:*  [board]"]);

    const set = await run(["views", "set", "stages", "--options", '{"groupBy":{"hideNone":true}}']);
    expect([set.code, set.out]).toEqual([0, "saved Stages: #stage:*  [board]"]);
    expect(await options("Stages")).toEqual({
      groupBy: { by: "prefix", prefix: "stage:", columns: ["idea", "built"], hideNone: true },
    });
    const table = await run([
      "views",
      "set",
      "Stages",
      "--layout",
      "table",
      "--query",
      "#stage:built",
    ]);
    expect(table.out).toBe("saved Stages: #stage:built  [table]");

    const bad = await run(["views", "set", "Stages", "--options", '{"groupBy":{"by":"assignee"}}']);
    expect(bad.code).not.toBe(0);
    expect((await run(["views", "set", "Stages", "--options", "not json"])).code).not.toBe(0);
    expect((await run(["views", "set", "Stages", "--options", "[]"])).code).not.toBe(0);
    expect((await run(["views", "set", "Stages"])).code).not.toBe(0);

    // `none` leaves the layout to each device again, as the PWA and MCP can.
    const cleared = await run(["views", "set", "Stages", "--layout", "none"]);
    expect([cleared.code, cleared.out]).toEqual([0, "saved Stages: #stage:built"]);
  });

  test("copies a view under a free name, or the one given", async () => {
    await run(["views", "add", "Copied", "#copied", "--layout", "grid"]);
    const copy = await run(["views", "copy", "copied"]);
    expect([copy.code, copy.out]).toEqual([0, "saved Copied copy: #copied  [grid]"]);
    const named = await run(["views", "copy", "Copied", "Copied again"]);
    expect(named.out).toBe("saved Copied again: #copied  [grid]");
    expect((await run(["views", "copy", "Copied", "copied copy"])).code).toBe(1);
    expect((await run(["views", "copy", "Nope"])).code).toBe(1);
  });

  test("replaces exact text in a note, all or none, and --if-match guards it", async () => {
    const id = (await run(["add", "# Plan\n- [ ] draft\n- [ ] ship"])).out;
    // `--` ends the flags, so a checklist line (it starts with a dash) is text.
    const done = await run(["replace", id, "--json", "--", "- [ ] draft", "- [x] draft"]);
    const shown = JSON.parse(done.out) as { body: string; updated_at: string };
    expect([done.code, shown.body]).toEqual([0, "# Plan\n- [x] draft\n- [ ] ship"]);

    expect((await run(["replace", id, "nowhere", "x"])).code).toBe(1);
    expect((await run(["replace", id, "--", "- [", "* ["])).code).toBe(1);
    const all = await run(["replace", id, "--all", "--json", "--", "- [", "* ["]);
    expect(JSON.parse(all.out).body).toBe("# Plan\n* [x] draft\n* [ ] ship");

    // Based on a version that is gone: refused, and the note stays as it was.
    expect((await run(["replace", id, "Plan", "Plans", "--if-match", shown.updated_at])).code).toBe(
      1,
    );
    const current = JSON.parse(all.out).updated_at as string;
    const ok = await run(["replace", id, "Plan", "Plans", "--if-match", current]);
    expect([ok.code, ok.out]).toEqual([0, id]);

    const afterReplace = (await noteOf(id)).updated_at;
    expect((await run(["append", id, "nope", "--if-match", shown.updated_at])).code).toBe(1);
    const appended = await run(["append", id, "more", "--if-match", afterReplace, "--json"]);
    expect(appended.code).toBe(0);
    const afterAppend = JSON.parse(appended.out).updated_at as string;

    expect((await run(["rm", id, "--if-match", afterReplace])).code).toBe(1);
    expect((await run(["rm", id, "--if-match", afterAppend])).code).toBe(0);
    // Keep the shared server's trash clean for the trash test below.
    expect((await run(["trash", "purge", id])).code).toBe(0);
  });

  test("set changes the body from --body, --file or --file -, with its metadata in one revision", async () => {
    const id = (await run(["add", "First body", "--tag", "keep"])).out;
    expect(
      await setNote(id, ["--body", "From a flag", "--title", "Set", "--add-tag", "new"]),
    ).toMatchObject({ title: "Set", body: "From a flag", tags: ["keep", "new"] });

    // A file's last newline is the file's, not the note's, as with stdin.
    const file = join(dir, "body.md");
    writeFileSync(file, "# From a file\nline\n");
    expect((await setNote(id, ["--file", file])).body).toBe("# From a file\nline");
    expect((await setNote(id, ["--file", "-"], "From stdin\n")).body).toBe("From stdin");

    // Stdin is read only when asked: what a loop or a harness pipes in is never the body.
    expect(
      await setNote(id, ["--add-tag", "reference"], "the rest of a loop's ids\n"),
    ).toMatchObject({
      body: "From stdin",
      tags: ["keep", "new", "reference"],
    });
    expect((await setNote(id, ["--body", ""])).body).toBe("");
  });

  test("show --body prints the raw body, so a note pipes back into set", async () => {
    const body = "# Raw\n\n- [ ] one\n  indented";
    const id = (await run(["add"], body)).out;
    const raw = await run(["show", "--body", id]);
    expect([raw.code, raw.raw]).toEqual([0, `${body}\n`]);
    expect((await setNote(id, ["--file", "-"], raw.raw.replace("one", "two"))).body).toBe(
      body.replace("one", "two"),
    );

    const both = await run(["show", "--body", "--json", id]);
    expect([both.code, both.out, JSON.parse(both.err)]).toEqual([
      1,
      "",
      { error: expect.stringContaining("--body") },
    ]);
  });

  test("set adds, removes and clears tags, guarded against a change made meanwhile", async () => {
    const id = (await run(["add", "Tagged", "--tag", "a", "--tag", "B", "--tag", "c"])).out;
    const edited = await setNote(id, ["--add-tag", "d", "--add-tag", "a", "--remove-tag", "b"]);
    expect(edited.tags).toEqual(["a", "c", "d"]);
    expect((await setNote(id, ["--remove-tag", "C"])).tags).toEqual(["a", "d"]);
    const cleared = await setNote(id, ["--clear-tags"]);
    expect(cleared.tags).toEqual([]);

    // --if-match, as scratchpad_update's if_match: a stale version is refused, nothing changes.
    const stale = cleared.updated_at;
    await run(["append", id, "meanwhile"]);
    const refused = await run(["set", id, "--add-tag", "x", "--if-match", stale]);
    expect([refused.code, refused.err]).toEqual([1, expect.stringMatching(/^pad: .*changed/)]);
    expect((await noteOf(id)).tags).toEqual([]);
  });

  test("set refuses an invocation that changes nothing or says two things", async () => {
    const id = (await run(["add", "Refusals"])).out;
    const before = await noteOf(id);
    const file = join(dir, "refusal.md");
    writeFileSync(file, "x");
    const refusals: [string[], string][] = [
      [[], ""],
      // Piped without --file -: not a body, so still nothing to set.
      [[], "piped"],
      [["--body", "a", "--file", file], ""],
      [["--body", "a", "--file", "-"], "piped"],
      [["--file", join(dir, "missing.md")], ""],
      [["--tag", "a", "--add-tag", "b"], ""],
      [["--clear-tags", "--remove-tag", "b"], ""],
      [["--tag", "a", "--clear-tags"], ""],
    ];
    // Refusals write nothing, so they can run at once.
    const answers = await Promise.all(
      refusals.map(
        async ([flags, stdin]) => [flags, await run(["set", id, ...flags], stdin)] as const,
      ),
    );
    for (const [flags, { code, err }] of answers)
      expect([flags, code, err]).toEqual([flags, 1, expect.stringMatching(/^pad: \S/)]);
    // With --json, the refusal is JSON too.
    const json = await run(["set", id, "--json"]);
    expect([json.code, JSON.parse(json.err)]).toEqual([1, { error: expect.stringMatching(/\S/) }]);
    // Nothing was written: the same version.
    expect(await noteOf(id)).toEqual(before);
  });

  test("edit removes its temporary file, and keeps it when it refuses to overwrite a change made meanwhile", async () => {
    const tmp = mkdtempSync(join(dir, "edit-"));
    const id = (await run(["add", "Before editing"])).out;
    // What the edits left behind: each has a folder of its own.
    const left = () => readdirSync(tmp).filter((name) => name.startsWith("pad-edit-"));
    const editor = (script: string) => {
      const path = join(tmp, "editor.sh");
      writeFileSync(path, `#!/bin/sh\n${script}\n`, { mode: 0o755 });
      return { TMPDIR: tmp, VISUAL: path };
    };

    const unchanged = await run(["edit", id], "", editor("true"));
    expect([unchanged.code, unchanged.out, unchanged.err, left()]).toEqual([
      0,
      id,
      "unchanged",
      [],
    ]);

    const failed = await run(["edit", id], "", editor("exit 3"));
    expect([failed.code, left()]).toEqual([1, []]);

    const edited = await run(["edit", id], "", editor(`printf 'After editing' > "$1"`));
    expect([edited.code, edited.out, left()]).toEqual([0, id, []]);
    expect((await noteOf(id)).body).toBe("After editing");

    // Someone else writes while the editor is open: the edit is refused, theirs stays, and the
    // temporary file stays with the text written meanwhile.
    const racing = editor(`"${pad}" append ${id} meanwhile >/dev/null; printf 'Mine' > "$1"`);
    const conflict = await run(["edit", id], "", racing);
    const [folder] = left();
    const file = join(tmp, folder!, `${id}.md`);
    expect([conflict.code, conflict.err]).toEqual([
      1,
      `pad: The note changed while you were editing it. Nothing was saved; your text is in ${file}: pad set ${id} --file ${file} puts it in place.`,
    ]);
    expect((await noteOf(id)).body).toBe("After editing\nmeanwhile");
    // Editing it again leaves the text that wasn't saved where it was said to be.
    await run(["edit", id], "", editor("true"));
    expect(readFileSync(file, "utf8")).toBe("Mine");
    if (process.platform !== "win32") expect(statSync(join(tmp, folder!)).mode & 0o777).toBe(0o700);
  });

  test("shares a note by link, lists it, and revokes it", async () => {
    const id = (await run(["add", "Shared from pad"])).out;
    const shared = await run(["share", id]);
    expect([shared.code, shared.out]).toEqual([0, expect.stringMatching(/\/s#[\w-]{43}$/)]);
    expect((await run(["share", id])).out).toBe(shared.out);
    expect((await run(["shares"])).out).toBe(`${shared.out}  Shared from pad`);
    const linking = (await run(["add", `Links to [[${id}]]`])).out;
    const set = await run(["share", linking, "--links"]);
    expect(set.out).toMatch(/^\S+\/s#[\w-]{43}$/);
    expect(set.err).toBe(`Shared with it:\n  ${shared.out}  Shared from pad`);
    const renewed = await run(["share", id, "--renew"]);
    expect([renewed.code, renewed.out]).toEqual([0, expect.stringMatching(/\/s#[\w-]{43}$/)]);
    expect(renewed.out).not.toBe(shared.out);
    expect((await run(["share", id, "--renew", "--links"])).code).not.toBe(0);
    const previewed = await run(["share", id, "--address", "standard"]);
    expect(previewed.out).toBe(renewed.out.replace("/s#", "/s/"));
    expect((await run(["share", id, "--address", "private"])).code).not.toBe(0);
    expect((await run(["share", id, "--address", "standard", "--preview"])).code).not.toBe(0);
    expect((await run(["share", id, "--renew", "--address", "private"])).out).toMatch(/\/s#/);
    // The other note was shared by itself, so it stays shared.
    expect((await run(["unshare", linking, "--along"])).out).toBe(
      `unshared what was shared with ${linking}`,
    );
    expect((await run(["shares"])).out.split("\n")).toHaveLength(2);
    await run(["unshare", linking]);
    expect((await run(["unshare", id])).out).toBe(`unshared ${id}`);
    expect((await run(["shares"])).err).toBe("(no shared notes)");
  });

  test("says on stderr that a visitor sees no text, and keeps stdout the link", async () => {
    const id = (await run(["add", '```pad-stat\nquery = "#a"\n    ```\n\nText'])).out;
    const preview = await run(["share", id, "--preview"]);
    expect([preview.out, preview.err]).toEqual([
      "(not shared)",
      expect.stringContaining("shows a visitor none of its text"),
    ]);
    const made = await run(["share", id]);
    expect([made.code, made.out]).toEqual([0, expect.stringMatching(/\/s#[\w-]{43}$/)]);
    expect(made.err).toContain("pad docs show sharing");
    const asJson = await run(["share", id, "--json"]);
    expect([JSON.parse(asJson.out).text_hidden, asJson.err]).toEqual([
      [expect.objectContaining({ id })],
      "",
    ]);
    await run(["unshare", id]);
  });

  test("lists backlinks and outgoing links with pad links (text and --json)", async () => {
    const target = (await run(["add", "Link target note"])).out;
    const source = (
      await run([
        "add",
        "Link source note\nSee [[Link target note]], [[Link target note|target]] and [[Missing target]]",
      ])
    ).out;
    const referrer = (await run(["add", `Link referrer\nPoints to [[${source}]]`])).out;
    const lone = (await run(["add", "Lone note"])).out;

    const text = await run(["links", source]);
    expect(text.code).toBe(0);
    expect(text.out).toBe(
      [
        "Linked from:",
        `  ${referrer}  Link referrer`,
        "Links:",
        `  [[Link target note]] → ${target}  Link target note`,
        `  [[Link target note|target]] → ${target}  Link target note`,
        "  [[Missing target]] → no note yet",
      ].join("\n"),
    );

    const json = await run(["links", source, "--json"]);
    expect(json.code).toBe(0);
    expect(JSON.parse(json.out)).toMatchObject({
      backlinks: [
        { id: referrer, title: "Link referrer", body: `Link referrer\nPoints to [[${source}]]` },
      ],
      links: [
        {
          target: "Link target note",
          text: "Link target note",
          note: { id: target, title: "Link target note" },
        },
        {
          target: "Link target note",
          text: "target",
          note: { id: target, title: "Link target note" },
        },
        { target: "Missing target", text: "Missing target", note: null },
      ],
    });

    const empty = await run(["links", lone]);
    expect([empty.code, empty.out]).toEqual([0, "Linked from:\n  (none)\nLinks:\n  (none)"]);

    expect((await run(["links", "missing-0001"])).code).toBe(1);
  });

  test("pad set and pad edit with --update-links rewrite links after a title change", async () => {
    const target = (await run(["add", "# Old CLI target\nbody"])).out;
    const linker = (
      await run(["add", "# CLI linker\nSee [[Old CLI target]] and [[Old CLI target|link]]."])
    ).out;

    // Without --update-links, renaming leaves links alone.
    await run(["set", target, "--title", "Mid CLI target"]);
    expect((await noteOf(linker)).body).toContain("[[Old CLI target]]");

    // Rename back, then rename with --update-links.
    await run(["set", target, "--title", "Old CLI target"]);
    const updated = await run([
      "set",
      target,
      "--title",
      "New CLI target",
      "--update-links",
      "--json",
    ]);
    expect(updated.code).toBe(0);
    expect(JSON.parse(updated.out)).toMatchObject({
      id: target,
      title: "New CLI target",
      updated_links: [{ id: linker }],
    });
    expect((await noteOf(linker)).body).toBe(
      "# CLI linker\nSee [[New CLI target]] and [[New CLI target|link]].",
    );

    // pad edit --update-links updates links when the body's first line renames the note.
    const editTarget = (await run(["add", "# Edit CLI target\nbody"])).out;
    const editLinker = (await run(["add", "# Edit CLI linker\nSee [[Edit CLI target]]."])).out;
    const tmp = mkdtempSync(join(dir, "edit-rename-"));
    const script = join(tmp, "editor.sh");
    writeFileSync(script, '#!/bin/sh\nprintf "# Final CLI target\\nbody" > "$1"\n', {
      mode: 0o755,
    });
    const edited = await run(["edit", editTarget, "--update-links"], "", {
      TMPDIR: tmp,
      VISUAL: script,
    });
    expect(edited.code).toBe(0);
    expect((await noteOf(editTarget)).title).toBe("Final CLI target");
    expect((await noteOf(editLinker)).body).toBe("# Edit CLI linker\nSee [[Final CLI target]].");
  });

  test("compares and sorts by a property", async () => {
    for (const n of ["10", "2", "-1"]) await run(["add", `Rank ${n}`, "--tag", `rank:${n}`]);
    const titles = async (args: string[]) => {
      const listed = await run(["ls", ...args, "--json"]);
      expect([args, listed.code, listed.err]).toEqual([args, 0, ""]);
      return (JSON.parse(listed.out) as Note[]).map((n) => n.title);
    };
    expect(await titles(["#rank>0", "--sort", "rank"])).toEqual(["Rank 2", "Rank 10"]);
    expect(await titles(["#rank<100", "--sort=-rank"])).toEqual(["Rank 10", "Rank 2", "Rank -1"]);
  });

  test("sorts by a column, and a saved view's order is the one `ls @view` follows", async () => {
    for (const n of ["b", "c", "a"]) await run(["add", `Sorted ${n}`, "--tag", `sortcol:${n}`]);
    const titles = async (args: string[]) => {
      const listed = await run(["ls", ...args, "--json"]);
      expect([args, listed.code, listed.err]).toEqual([args, 0, ""]);
      return (JSON.parse(listed.out) as Note[]).map((n) => n.title);
    };
    expect(await titles(["#sortcol:*", "--sort", "title"])).toEqual([
      "Sorted a",
      "Sorted b",
      "Sorted c",
    ]);
    const made = await run(["views", "add", "ByTitle", "#sortcol:*", "--sort=-title"]);
    expect([made.code, made.err]).toEqual([0, ""]);
    expect((await titles(["@ByTitle"]))[0]).toBe("Sorted c");
    // The person's own --sort wins over the view's.
    expect((await titles(["@ByTitle", "--sort", "title"]))[0]).toBe("Sorted a");
    const set = await run(["views", "set", "ByTitle", "--sort", "abs(amount)"]);
    expect([set.code, set.err]).toEqual([0, ""]);
    expect(JSON.parse((await run(["views", "--json"])).out)).toContainEqual(
      expect.objectContaining({
        name: "ByTitle",
        options: { sort: { by: "abs(amount)", desc: false } },
      }),
    );
    expect((await run(["views", "set", "ByTitle", "--sort", "none"])).code).toBe(0);
    expect((await titles(["@ByTitle"]))[0]).toBe("Sorted a");
    expect((await run(["views", "set", "ByTitle", "--sort", "a:b"])).code).not.toBe(0);
  });

  test("reads relative dates in the zone --tz names", async () => {
    expect((await run(["ls", "#rank<today", "--tz", "Asia/Tokyo"])).code).toBe(0);
    const refused = await run(["ls", "#rank<today", "--tz", "Nowhere/Here"]);
    expect([refused.code, refused.err]).toEqual([1, expect.stringContaining("time zone")]);
  });

  test("files a note under a page, lists what is under it, and moves it to the top", async () => {
    const page = (await run(["add", "Project page"])).out;
    const sub = (await run(["add", "A subpage", "--parent", page])).out;
    expect((await run(["ls", "--parent", page])).out).toContain(`${sub}  A subpage`);
    expect((await run(["ls", "--parent", "none"])).out).toContain(`Project page +1 under`);
    // Only the pages: the page, not what is under it.
    const pages = (await run(["ls", "--pages"])).out;
    expect(pages).toContain(`${page}  Project page`);
    expect(pages).not.toContain(sub);
    // Every page of what a search finds, counted (`--json`: the API's own answer).
    expect((await run(["ls", "--parent", page, "--count"])).out).toBe("1");
    expect(JSON.parse((await run(["ls", "--parent", page, "--count", "--json"])).out)).toEqual({
      count: 1,
    });
    expect((await run(["show", sub])).out).toContain(`under ${page}`);
    await run(["set", sub, "--parent", "none"]);
    expect((await run(["ls", "--parent", page])).err).toBe("(no notes)");
  });

  test("deletes to the trash, renames views, and restores or purges from pad trash", async () => {
    const id = (await run(["add", "Trashed from pad"])).out;
    const rm = await run(["rm", id]);
    expect([rm.code, rm.out]).toEqual([
      0,
      `moved ${id} to the trash for 30 days (pad trash restore ${id} brings it back)`,
    ]);
    await run(["views", "add", "Old name", "#old"]);
    const renamed = await run(["views", "rename", "old name", "Gone view"]);
    expect(renamed.out).toBe("renamed Old name to Gone view");
    expect((await run(["views", "rm", "Gone view"])).out).toContain("moved Gone view to the trash");
    expect((await run(["views", "add", "gone view", "x"])).code).toBe(1);

    const listed = (await run(["trash"])).out.split("\n");
    expect(listed).toEqual([
      expect.stringMatching(
        new RegExp(`^${id}  Trashed from pad  \\(deleted [\\d-]+, gone [\\d-]+\\)$`),
      ),
      expect.stringMatching(/^@Gone view {2}#old {2}\(view, deleted/),
    ]);
    expect((await run(["trash", "restore", id])).out).toBe("restored Trashed from pad");
    expect((await run(["ls", "Trashed"])).out).toContain("Trashed from pad");
    expect((await run(["trash", "purge", "@gone view"])).out).toBe(
      "deleted Gone view permanently (it stays in backups until they expire)",
    );
    expect((await run(["trash"])).err).toBe("(no notes or views in the trash)");
    expect((await run(["trash", "restore", "nothing"])).code).toBe(1);
  });

  test("shows a past revision whole and reverts a note to it, honoring --if-match", async () => {
    const parent = (await run(["add", "History parent"])).out;
    const created = JSON.parse(
      (
        await run([
          "add",
          "First body line",
          "--title",
          "Rev One",
          "--tag",
          "alpha",
          "--tag",
          "reference",
          "--parent",
          parent,
          "--json",
        ])
      ).out,
    ) as Note;
    const second = JSON.parse(
      (
        await run(
          [
            "set",
            created.id,
            "--title",
            "Rev Two",
            "--body",
            "Second body line",
            "--tag",
            "beta",
            "--json",
          ],
          "",
          { PAD_AUTHOR: "other-author" },
        )
      ).out,
    ) as Note;
    const revs = JSON.parse((await run(["history", created.id, "--json"])).out) as { id: number }[];
    expect(revs.length).toBe(2);
    expect(second).toMatchObject({ author: "human", client: "pad", caller: null });
    expect((await run(["history", created.id])).out).toContain("  other-author (pad)  Rev Two");
    const firstRev = String(revs[1]!.id);

    const shown = await run(["show", created.id, "--rev", firstRev]);
    expect([shown.code, shown.out]).toEqual([0, expect.stringContaining("Rev One")]);
    expect(shown.out).toContain("First body line");
    const raw = await run(["show", created.id, "--rev", firstRev, "--body"]);
    expect([raw.code, raw.out]).toEqual([0, "First body line"]);
    const asJson = await run(["show", created.id, "--rev", firstRev, "--json"]);
    expect([asJson.code, JSON.parse(asJson.out)]).toEqual([
      0,
      expect.objectContaining({ id: revs[1]!.id, title: "Rev One", body: "First body line" }),
    ]);

    const stale = await run(["revert", created.id, firstRev, "--if-match", created.updated_at]);
    expect(stale.code).toBe(1);

    const reverted = await run([
      "revert",
      created.id,
      firstRev,
      "--if-match",
      second.updated_at,
      "--json",
    ]);
    expect([reverted.code, JSON.parse(reverted.out)]).toEqual([
      0,
      expect.objectContaining({
        id: created.id,
        title: "Rev One",
        body: "First body line",
        tags: ["alpha", "reference"],
        parent_id: parent,
      }),
    ]);
  });

  test("says how a property changed, with a delta and its filters", async () => {
    const added = await run(["add", "Flat", "--tag", "rent:brl2000", "--json"]);
    const { id } = JSON.parse(added.out) as Note;
    await run(["set", id, "--tag", "rent:brl2100"], "", { PAD_AUTHOR: "landlord" });

    const changes = await run(["history", id, "--property", "rent", "--order", "asc"]);
    expect(changes.code).toBe(0);
    expect(changes.out.split("\n")).toEqual([
      expect.stringMatching(/^\d{4}-\d{2}-\d{2}  brl2000  human$/),
      expect.stringMatching(/^\d{4}-\d{2}-\d{2}  brl2100  \(\+brl100\.00\)  landlord$/),
    ]);
    const mine = await run(["history", id, "--property", "rent", "--author", "landlord"]);
    expect(mine.out).toContain("brl2100");
    expect(mine.out).not.toContain("human");

    const stray = await run(["history", id, "--since", "this-year"]);
    expect([stray.code, stray.err]).toEqual([1, expect.stringContaining("--property")]);
  });

  test("lists a note's checklist progress, whatever its tags", async () => {
    await run(["add", "Release rules\n\n- [x] one\n- [ ] two", "--tag", "reference"]);
    expect((await run(["ls", "Release rules"])).out).toContain("Release rules 1/2");
  });

  test("previews what pad share will expose without creating a link", async () => {
    const target = (await run(["add", "Preview linked note"])).out;
    const hub = (await run(["add", `Hub linking [[${target}]]`])).out;
    const preview = await run(["share", hub, "--preview"]);
    expect(preview.code).toBe(0);
    expect(preview.out).toContain("not shared");
    expect(preview.out).toContain("Preview linked note");
    const asJson = await run(["share", hub, "--preview", "--json"]);
    expect([asJson.code, JSON.parse(asJson.out)]).toEqual([
      0,
      expect.objectContaining({
        share: null,
        linked: [{ id: target, title: "Preview linked note", shared: false }],
      }),
    ]);
    expect((await run(["shares"])).out).not.toContain(hub);
  });

  test("exports to a .tar and imports it, without a file left half written", async () => {
    const file = join(dir, "export.tar");
    const whole = await run(["export", file]);
    expect([whole.code, whole.out]).toEqual([0, expect.stringMatching(/history, and 0 files$/)]);
    expect(existsSync(`${file}.part`)).toBe(false);
    const again = await run(["import", file]);
    expect(again.code).toBe(0);
    expect(again.out).toContain("created 0, skipped");
    const backup = join(dir, "pad-owner.json.gz");
    await Bun.write(backup, Bun.gzipSync(JSON.stringify([{ title: "From a backup" }])));
    expect((await run(["import", backup])).out).toContain("created 1, skipped 0");
    const missing = await run(["import", join(dir, "nothing.tar")]);
    expect([missing.code, missing.err]).toEqual([1, expect.stringContaining("Can't read")]);
  });

  test("exports filtered by --query and --parent", async () => {
    const page = (await run(["add", "Export parent"])).out;
    const child = (await run(["add", "Export child unique-needle", "--parent", page])).out;
    const byQuery = JSON.parse((await run(["export", "-", "--query", "unique-needle"])).out) as {
      notes: Note[];
    };
    expect(byQuery.notes.map((n) => n.id)).toEqual([child]);
    const byParent = JSON.parse((await run(["export", "-", "--parent", page])).out) as {
      notes: Note[];
    };
    expect(byParent.notes.map((n) => n.id)).toEqual([child]);
  });

  test("lists the activity log with filters and --json", async () => {
    const id = (await run(["add", "Activity CLI note"], "", { PAD_AUTHOR: "cli-agent" })).out;
    await run(["pin", id], "", { PAD_AUTHOR: "cli-agent" });

    const text = await run(["activity", "--target", id, "--author", "agent", "--unreviewed"]);
    expect(text.code).toBe(0);
    expect(text.out).toContain("note.pin");
    expect(text.out).toContain("note.create");
    expect(text.out).toContain("cli-agent");

    const asJson = await run(["activity", "--target", id, "--json"]);
    expect(asJson.code).toBe(0);
    const sessions = JSON.parse(asJson.out) as ActivitySession[];
    expect(sessions).toMatchObject([
      {
        author: "cli-agent",
        entries: [
          { action: "note.pin", target: id },
          { action: "note.create", target: id },
        ],
      },
    ]);
    expect(text.out.split("\n")[0]).toContain("cli-agent (pad) · 2 changes");

    const ofPad = await run(["activity", "--target", id, "--client", "pad", "--count"]);
    const ofMcp = await run(["activity", "--target", id, "--client", "mcp", "--count"]);
    expect([ofPad.out, ofMcp.out]).toEqual(["2", "0"]);

    // On a change, the model making it, --model before PAD_MODEL; on a list, what one made.
    const env = { PAD_AUTHOR: "cli-agent", PAD_MODEL: "gpt-5.5" };
    await run(["append", id, "more"], "", env);
    await run(["append", id, "and more", "--model", "claude-opus-5-5"], "", env);
    const history = await run(["history", id], "", env);
    expect(history.out).toContain("cli-agent (pad · gpt-5.5)");
    expect(history.out).toContain("cli-agent (pad · claude-opus-5-5)");
    const ofModel = await run(["activity", "--target", id, "--model", "gpt-5.5", "--count"]);
    const ofAny = await run(["activity", "--target", id, "--count"], "", env);
    expect([ofModel.out, ofAny.out]).toEqual(["1", "4"]);

    const reviewed = await run(["activity", "--target", id, "--reviewed"]);
    expect([reviewed.code, reviewed.out, reviewed.err]).toEqual([0, "", "(no activity)"]);

    const count = await run(["activity", "--target", id, "--count"]);
    expect([count.code, count.out]).toEqual([0, "4"]);

    const conflict = await run(["activity", "--reviewed", "--unreviewed"]);
    expect(conflict.code).toBe(1);
    expect(conflict.err).toContain("--reviewed");
  });

  test("shows, reviews and reverts changes by their ids in the activity log", async () => {
    const id = (await run(["add", "Undo me"], "", { PAD_AUTHOR: "cli-agent" })).out;
    const mine = (await run(["add", "Keep this"])).out;
    await run(["set", mine, "--title", "Keep that"], "", { PAD_AUTHOR: "cli-agent" });
    await run(["append", mine, "my own"]);
    const idsOf = async (target: string) => {
      const log = await run(["activity", "--target", target, "--author", "agent", "--json"]);
      return (JSON.parse(log.out) as ActivitySession[]).flatMap((s) => s.entries.map((e) => e.id));
    };
    const [created] = await idsOf(id);
    const [edited] = await idsOf(mine);

    const shown = await run(["activity", "show", `${created}`]);
    expect([shown.code, shown.out]).toEqual([0, expect.stringContaining('Created "Undo me"')]);
    expect(shown.out).toContain("+Undo me");

    const reviewed = await run(["activity", "review", `${created}`]);
    expect([reviewed.code, reviewed.out]).toEqual([0, 'reviewed Created "Undo me"']);
    expect((await run(["activity", "--target", id, "--reviewed"])).out).toContain("[reviewed]");

    const reverted = await run(["activity", "revert", `${created}`, `${edited}`]);
    expect(reverted.code).toBe(0);
    expect(reverted.out).toContain('reverted Created "Undo me"');
    expect(reverted.out).toContain('needs a hand: Edited "Keep that"');
    expect((await run(["trash"])).out).toContain(id);
    expect((await run(["show", mine])).out).toContain("my own");

    const unknown = await run(["activity", "revert", "999999"]);
    expect([unknown.code, unknown.err]).toEqual([1, expect.stringContaining("No activity entry")]);
  });

  test("serves the PWA and its root files from inside the executable", async () => {
    const port = String(await pickFreePort());
    const proc = Bun.spawn([pad, "serve"], {
      env: spawnEnv({
        PAD_PORT: port,
        PAD_DB: join(dir, "serve.db"),
        PAD_TOKEN: "",
        NODE_ENV: "production",
      }),
      stdout: "ignore",
      stderr: "ignore",
    });
    try {
      const base = `http://127.0.0.1:${port}`;
      await upAt(`${base}/api/health`);
      // A build says the commit it was built from: this checkout's.
      expect(await (await fetch(`${base}/api/health`)).json()).toEqual({
        ok: true,
        version: shortCommit(gitHead() ?? "dev"),
      });
      const page = await (await fetch(base)).text();
      const script = /src="([^"]+\.js)"/.exec(page)?.[1] ?? "(no script in the page)";
      const statuses = await Promise.all(
        ["/sw.js", "/manifest.webmanifest", "/icon.svg", script].map(async (path) => [
          path,
          (await fetch(new URL(path, base))).status,
        ]),
      );
      expect(statuses).toEqual([
        ["/sw.js", 200],
        ["/manifest.webmanifest", 200],
        ["/icon.svg", 200],
        [script, 200],
      ]);
      expect((await checkAllChunks(base, page)).broken).toEqual([]);
      // The production build: without it, React's development build and Query's devtools
      // (their `tsqd-` classes) shipped too, half again as much to download and run.
      expect((await (await fetch(new URL(script, base))).text()).includes("tsqd-")).toBe(false);
    } finally {
      proc.kill("SIGINT");
      await proc.exited;
    }
  }, 60_000);
});

describe("compiled pad: backups", () => {
  const { bucket, objects, state } = memoryBucket();
  const older = backupName("2026-11-30T00:00:00.000Z", "owner");
  const newer = backupName("2026-12-01T00:00:00.000Z", "owner");
  let backed: TestServer;

  beforeAll(async () => {
    objects.set(PREFIX + older, new Uint8Array([1]));
    objects.set(PREFIX + newer, new Uint8Array([1]));
    objects.set(`${PREFIX}notes.txt`, new Uint8Array([1]));
    backed = await testServer({ bucket, token: "t" });
  });
  afterAll(() => backed.stop());

  const listing = [`${newer}  2026-12-01T00:00:00.000Z`, `${older}  2026-11-30T00:00:00.000Z`];
  const override = () => ({ PAD_URL: backed.url.origin, PAD_TOKEN: "t" });

  test("lists the backups newest first with each time, and --json the same", async () => {
    const text = await run(["backups"], "", override());
    expect([text.code, text.out]).toEqual([0, listing.join("\n")]);
    const json = JSON.parse((await run(["backups", "--json"], "", override())).out);
    expect(json).toMatchObject({
      enabled: true,
      backups: [
        { name: newer, taken_at: "2026-12-01T00:00:00.000Z" },
        { name: older, taken_at: "2026-11-30T00:00:00.000Z" },
      ],
    });
  });

  test("uses the pad login, with no PAD_* override", async () => {
    const env = { PAD_URL: "", PAD_TOKEN: "", XDG_CONFIG_HOME: mkdtempSync(join(dir, "login-")) };
    expect((await run(["login", backed.url.origin, "--token-stdin"], "t", env)).code).toBe(0);
    const r = await run(["backups"], "", env);
    expect([r.code, r.out]).toEqual([0, listing.join("\n")]);
  });

  test("triggers a backup with pad backups run and prints aggregate totals", async () => {
    const r = await run(["backups", "run"], "", override());
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/^backup taken \(1 user, .*, \d+ pruned\)$/);
    const cooldown = await run(["backups", "run"], "", override());
    expect(cooldown.code).toBe(1);
  });

  test("says when the server has no backup bucket", async () => {
    const text = await run(["backups"]);
    expect([text.code, text.err]).toEqual([0, "(no backups: the server has no backup bucket)"]);
    expect(JSON.parse((await run(["backups", "--json"])).out)).toMatchObject({
      enabled: false,
      backups: [],
    });
  });

  test("exits 1 with one line when the bucket can't be reached", async () => {
    state.down = true;
    const r = await run(["backups"], "", override());
    state.down = false;
    expect([r.code, r.out, r.err]).toEqual([
      1,
      "",
      expect.stringMatching(
        /^pad: The backup bucket can't be reached right now \(request [\w-]+\)$/,
      ),
    ]);
  });
});

describe("compiled pad: the release check", () => {
  // What the release workflow runs on each system's binary (scripts/smoke-release.ts).
  test("passes the release smoke test, and fails it for another version", async () => {
    const smoke = async (target: string, version: string) => {
      const proc = Bun.spawn(["bun", "scripts/smoke-release.ts", target, version], {
        cwd: ROOT,
        env: spawnEnv(),
        stdout: "pipe",
        stderr: "pipe",
      });
      const [code, out, err] = await Promise.all([
        proc.exited,
        new Response(proc.stdout).text(),
        new Response(proc.stderr).text(),
      ]);
      return { code, out, err };
    };
    const good = await smoke(pad, VERSION);
    expect([good.code, good.err, good.out]).toEqual([
      0,
      "",
      expect.stringContaining("ok  mcp lists its tools"),
    ]);
    const bad = await smoke(pad, "0.0.0-wrong");
    expect(bad.code).not.toBe(0);
    expect(bad.err).toContain("--version says 0.0.0-wrong");
  }, 30_000);

  test("fails right away with pad serve's output when the server exits early", async () => {
    const fake = join(dir, "pad-failing-serve");
    writeFileSync(
      fake,
      [
        "#!/usr/bin/env bun",
        'if (process.argv[2] === "--version") { console.log("pad v1.0.0"); process.exit(0); }',
        // Effect logs fatal startup errors (like a port already in use) to stdout.
        'console.log("ERROR: server failed: boom on startup");',
        "process.exit(1);",
      ].join("\n"),
    );
    chmodSync(fake, 0o755);
    const started = Date.now();
    const proc = Bun.spawn(["bun", "scripts/smoke-release.ts", fake, "1.0.0"], {
      cwd: ROOT,
      env: spawnEnv(),
      stdout: "pipe",
      stderr: "pipe",
    });
    const [code, err] = await Promise.all([proc.exited, new Response(proc.stderr).text()]);
    expect(Date.now() - started).toBeLessThan(10_000);
    expect(code).not.toBe(0);
    expect(err).toContain("pad serve exited with code 1");
    expect(err).toContain("boom on startup");
  }, 15_000);
});

describe("compiled pad: updates", () => {
  // A GitHub that knows one latest release and no attestations at all.
  const releases = (tag: string) =>
    Bun.serve({
      port: 0,
      fetch: (req) => {
        const { pathname } = new URL(req.url);
        if (pathname.endsWith("/releases/latest"))
          return Response.json({
            tag_name: tag,
            body: "### Features\n* **cli:** a thing",
            assets: [
              "pad-linux-x64",
              "pad-linux-arm64",
              "pad-macos-arm64",
              "pad-windows-x64.exe",
              "SHA256SUMS",
            ].map((name) => ({
              name,
              browser_download_url: `http://${req.headers.get("host")}/dl/${name}`,
            })),
          });
        if (pathname.startsWith("/dl/")) return new Response("a different program");
        return new Response("none", { status: 404 });
      },
    });
  const checking = (api: string, config = mkdtempSync(join(dir, "cfg-"))) => ({
    PAD_RELEASES_API: api,
    PAD_NO_UPDATE_CHECK: "",
    XDG_CONFIG_HOME: config,
  });

  test("prints the update notice from cache between checks, never when turned off", async () => {
    const github = releases("v99.0.0");
    try {
      const env = checking(`http://127.0.0.1:${github.port}`);
      const notice =
        "pad v99.0.0 is out: https://github.com/Levieber/my-scratchpad/releases/tag/v99.0.0 (pad update)";
      const first = await run(["ls"], "", env);
      expect(first.err).toBe(notice);
      expect(first.code).toBe(0);
      expect((await run(["ls"], "", env)).err).toBe(notice);
      const off = await run(["ls"], "", {
        ...checking(env.PAD_RELEASES_API),
        PAD_NO_UPDATE_CHECK: "1",
      });
      expect(off.err).toBe("");
    } finally {
      await github.stop(true);
    }
  });

  test("never fails a command: an unreachable GitHub is silent", async () => {
    const r = await run(["ls"], "", checking("http://127.0.0.1:9"));
    expect([r.code, r.err]).toEqual([0, ""]);
  });

  test("does nothing when already on the latest", async () => {
    const github = releases(`v${VERSION}`);
    try {
      const r = await run(["update"], "", checking(`http://127.0.0.1:${github.port}`));
      expect([r.code, r.out, r.err]).toEqual([
        0,
        `pad v${VERSION} is up to date.`,
        "Checking for updates...",
      ]);
    } finally {
      await github.stop(true);
    }
  });

  test("refuses a newer file GitHub has no attestation for, leaving pad as it was", async () => {
    const github = releases("v99.0.0");
    const copy = join(dir, "pad-to-update");
    writeFileSync(copy, readFileSync(pad));
    chmodSync(copy, 0o755);
    try {
      const proc = Bun.spawn([copy, "update"], {
        env: spawnEnv({
          ...checking(`http://127.0.0.1:${github.port}`),
          PAD_URL: server.url.origin,
        }),
        stdout: "pipe",
        stderr: "pipe",
      });
      const [err, code] = await Promise.all([new Response(proc.stderr).text(), proc.exited]);
      expect(code).toBe(1);
      expect(err).toContain("Update stopped:");
      expect(err).toContain("failed its attestation check");
      expect(readFileSync(copy)).toEqual(readFileSync(pad));
    } finally {
      await github.stop(true);
    }
  }, 30_000);
});

// Follows every script, stylesheet, and transitive chunk reference embedded in `page`.
async function checkAllChunks(base: string, page: string) {
  const seen = new Set<string>();
  const queue = [...page.matchAll(/(?:src|href)="(\/[^"?#]+\.(?:js|css))"/g)].map((m) => m[1]!);
  const broken: string[] = [];
  while (queue.length) {
    const path = queue.shift()!;
    if (seen.has(path)) continue;
    seen.add(path);
    const res = await fetch(new URL(path, base));
    const type = res.headers.get("content-type") ?? "";
    if (res.status !== 200 || type.includes("application/json")) {
      broken.push(`${path} -> ${res.status} (${type})`);
      continue;
    }
    if (path.endsWith(".js")) {
      const body = await res.text();
      for (const m of body.matchAll(/"(\/chunk-[\w.-]+\.(?:js|css))"/g)) {
        if (!seen.has(m[1]!)) queue.push(m[1]!);
      }
    }
  }
  return { count: seen.size, broken };
}

// What production runs (scripts/start.sh): each server built into an executable of its own.
describe("the servers as executables", () => {
  test("each program that serves converts an image in a process of itself, with an empty environment", async () => {
    const gif = "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
    for (const program of ["pad", "pad-server", "pad-services"]) {
      const convert = async (input: Uint8Array) => {
        const proc = Bun.spawn([join(dir, program), "convert-image"], {
          stdin: input,
          env: {},
          cwd: "/",
          stdout: "pipe",
          stderr: "pipe",
        });
        const out = await new Response(proc.stdout).bytes();
        return { out, said: await new Response(proc.stderr).text(), code: await proc.exited };
      };
      const { out, said, code } = await convert(Buffer.from(gif, "base64"));
      expect([program, said, code]).toEqual([program, "", 0]);
      const line = out.indexOf(10);
      expect(Buffer.from(out.subarray(0, line)).toString()).toBe("image/webp");
      expect(await new Bun.Image(out.subarray(line + 1)).metadata()).toMatchObject({
        width: 1,
        format: "webp",
      });
      expect(await convert(Buffer.from("no image"))).toMatchObject({ said: "unreadable", code: 3 });
    }
  });

  test("the API serves the PWA it carries, its lazy chunks prefetched and served", async () => {
    const port = String(await pickFreePort());
    const proc = Bun.spawn([join(dir, "pad-server")], {
      env: spawnEnv({
        PAD_PORT: port,
        PAD_DB: join(dir, "server.db"),
        PAD_TOKEN: "",
        NODE_ENV: "production",
      }),
      stdout: "pipe",
      stderr: "ignore",
    });
    try {
      const base = `http://127.0.0.1:${port}`;
      await upAt(`${base}/api/health`);
      // A build says the commit it was built from: this checkout's.
      expect(await (await fetch(`${base}/api/health`)).json()).toEqual({
        ok: true,
        version: shortCommit(gitHead() ?? "dev"),
      });
      const page = await (await fetch(base)).text();
      const files = [...page.matchAll(/(?:src|href)="(\/[^"]+\.(?:js|css))"/g)].map((m) => m[1]!);
      const lazy = files.filter((f) => page.includes(`rel="prefetch" crossorigin href="${f}"`));
      expect(lazy.length).toBeGreaterThanOrEqual(4);
      const sw = await fetch(new URL("/sw.js", base));
      expect(sw.status).toBe(200);
      // Follow eager static imports too, not only tags in index.html (catches dropped split chunks).
      const chunks = await checkAllChunks(base, page);
      expect(chunks.count).toBeGreaterThan(files.length);
      expect(chunks.broken).toEqual([]);
    } finally {
      proc.kill("SIGINT");
      await proc.exited;
    }
    // Built already: nothing to build at start, and nothing bundled on the first request.
    expect(await new Response(proc.stdout).text()).toContain("PWA built into the executable");
  }, 60_000);

  // What Railway runs: the API with the remote MCP server on its origin. The platform's PORT is the
  // one port, and the MCP tools call the API beside them on loopback, whatever PAD_URL says.
  test("the services executable: /mcp on the API's port, its tools calling the API", async () => {
    const apiPort = String(await pickFreePort("0.0.0.0"));
    const mcpBase = `http://127.0.0.1:${apiPort}`;
    const proc = Bun.spawn([join(dir, "pad-services")], {
      env: spawnEnv({
        PORT: apiPort,
        PAD_PORT: "",
        PAD_URL: "http://127.0.0.1:9",
        PAD_DB: join(dir, "services.db"),
        PAD_SETUP_TOKEN: "services-setup-token",
        NODE_ENV: "production",
      }),
      stdout: "ignore",
      stderr: "ignore",
    });
    try {
      await upAt(`http://127.0.0.1:${apiPort}/api/health`);
      // The API's origin is the resource's: a connector is given one address.
      const metadata = (await (
        await fetch(`${mcpBase}/.well-known/oauth-protected-resource/mcp`)
      ).json()) as { resource: string; authorization_servers: string[] };
      expect(metadata).toMatchObject({
        resource: `${mcpBase}/mcp`,
        authorization_servers: [mcpBase],
      });
      expect((await fetch(`${mcpBase}/mcp`, { method: "POST" })).status).toBe(401);

      // The owner approves a connector at the API, as claude.ai would have them do; the MCP half
      // only recognizes the token it is given.
      const apiBase = `http://127.0.0.1:${apiPort}`;
      const json = { "content-type": "application/json" };
      const session = await fetch(`${apiBase}/api/auth/setup`, {
        method: "POST",
        headers: json,
        body: JSON.stringify({
          setup_token: "services-setup-token",
          username: "owner",
          password: "owner-long-password",
        }),
      });
      const cookie = session.headers.getSetCookie()[0]!.split(";")[0]!;
      const callback = "https://claude.ai/api/mcp/auth_callback";
      const verifier = "v".repeat(43);
      const { client_id } = (await (
        await fetch(`${apiBase}/oauth/register`, {
          method: "POST",
          headers: json,
          body: JSON.stringify({
            client_name: "Claude",
            redirect_uris: [callback],
            token_endpoint_auth_method: "none",
          }),
        })
      ).json()) as { client_id: string };
      const consent = await fetch(`${apiBase}/api/oauth/authorization`, {
        method: "POST",
        headers: { ...json, cookie, origin: apiBase },
        body: JSON.stringify({
          response_type: "code",
          client_id,
          redirect_uri: callback,
          code_challenge: new Bun.CryptoHasher("sha256").update(verifier).digest("base64url"),
          code_challenge_method: "S256",
          state: "s",
          decision: "allow",
          as: "app",
        }),
      });
      const code =
        new URL(((await consent.json()) as { redirect_to: string }).redirect_to).searchParams.get(
          "code",
        ) ?? "";
      const { access_token } = (await (
        await fetch(`${apiBase}/oauth/token`, {
          method: "POST",
          body: new URLSearchParams({
            grant_type: "authorization_code",
            code,
            client_id,
            code_verifier: verifier,
            redirect_uri: callback,
          }),
        })
      ).json()) as { access_token: string };

      const client = new McpClient({ name: "test", version: "0" });
      await client.connect(
        new StreamableHTTPClientTransport(new URL(`${mcpBase}/mcp`), {
          requestInit: { headers: { authorization: `Bearer ${access_token}` } },
        }),
      );
      const created = await client.callTool({
        name: "scratchpad_create",
        arguments: { body: "# Through loopback\nfrom the MCP half" },
      });
      await client.close();
      expect(created.isError).toBeFalsy();
      const notes = (await (
        await fetch(`http://127.0.0.1:${apiPort}/api/notes?q=loopback`, {
          headers: { cookie },
        })
      ).json()) as { title: string; author: string }[];
      expect(notes).toMatchObject([{ title: "Through loopback", author: "claude" }]);
    } finally {
      proc.kill("SIGTERM");
    }
    // A redeploy's SIGTERM is a clean stop for both, not a crash the restart policy counts.
    expect(await proc.exited).toBe(0);
  }, 60_000);
});
