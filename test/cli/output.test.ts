// What `pad` prints where, as the next command, a full disk and a terminal find it.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { pickFreePort } from "@scripts/free-port";
import { finished } from "@test/cli/support";
import { apiOn, memoryBucket, ROOT, spawnEnv, type TestServer, testServer } from "@test/support";

import { marked } from "@/cli/output";
import type { Note } from "@/shared/domain/domain";

const TOKEN = "whole-account-token";
const ESC = "\u001b";
const HOSTILE = `# Trip\n${ESC}]0;owned${ESC}\\ red ${ESC}[31m, a rewritten\rline, \u009b2J and a\ttab`;
const dir = mkdtempSync(join(tmpdir(), "pad-output-"));
let server: TestServer;
let empty: TestServer;
let id: string;

beforeAll(async () => {
  [server, empty] = await Promise.all([
    testServer({ token: TOKEN, bucket: memoryBucket().bucket }),
    testServer({ bucket: memoryBucket().bucket }),
  ]);
  id = ((await api("POST", "/api/notes", { body: HOSTILE })) as Note).id;
});
afterAll(async () => {
  await Promise.all([server.stop(), empty.stop()]);
  rmSync(dir, { recursive: true, force: true });
});

const api = <T>(method: string, path: string, body?: unknown) =>
  apiOn(server.url, "human", TOKEN)<T>(method, path, body);
const cli = [process.execPath, join(ROOT, "src/cli.ts")];
const env = (more: Record<string, string> = {}) =>
  spawnEnv({ PAD_URL: server.url.origin, PAD_TOKEN: TOKEN, XDG_CONFIG_HOME: dir, ...more });
const pad = (args: string[], more: Record<string, string> = {}, stdin = "") =>
  finished(
    Bun.spawn([...cli, ...args], {
      cwd: dir,
      env: env(more),
      stdin: new Blob([stdin]),
      stdout: "pipe",
      stderr: "pipe",
    }),
  );
/** A line for a shell, where `pad` is the program. */
const shell = (line: string, more: Record<string, string> = {}) =>
  finished(
    Bun.spawn(["bash", "-c", `set -o pipefail; pad() { "$BUN" "$CLI" "$@"; }; ${line}`], {
      cwd: dir,
      env: env({ BUN: cli[0]!, CLI: cli[1]!, ...more }),
      stdout: "pipe",
      stderr: "pipe",
    }),
  );
/** What a terminal gets from `pad`, its stdout and stderr together. */
const onTerminal = async (...args: string[]) => {
  const pieces: Uint8Array[] = [];
  const ended = Promise.withResolvers<void>();
  const proc = Bun.spawn([...cli, ...args], {
    env: env(),
    terminal: {
      cols: 200,
      rows: 50,
      data: (_terminal, piece) => void pieces.push(piece.slice()),
      exit: () => ended.resolve(),
    },
  });
  await Promise.all([proc.exited, ended.promise]);
  return new TextDecoder().decode(Buffer.concat(pieces));
};

// Only Linux has a disk that is always full.
const onLinux = test.skipIf(process.platform !== "linux");

test("a new token goes through a pipe into a sign-in, unchanged", async () => {
  const create = "pad token create --name server --scope notes:read:self";
  const home = join(dir, "other-machine");
  const piped = await shell(
    `${create} | PAD_TOKEN= PAD_URL= XDG_CONFIG_HOME="${home}" pad login "$PAD_URL" --token-stdin`,
  );
  expect(piped.err).toContain("shown only once");
  expect(piped.code).toBe(0);
  const saved = JSON.parse(readFileSync(join(home, "scratchpad", "config.json"), "utf8"));
  expect(saved.token).toMatch(/^padpat_\S+$/);
  const listed = await pad(["ls"], { PAD_TOKEN: "", PAD_URL: "", XDG_CONFIG_HOME: home });
  expect(listed).toMatchObject({ code: 0, out: expect.stringContaining("Trip") });
});

test("what can't be a token is refused as that, and not as a server that is gone", async () => {
  const args = ["login", server.url.origin, "--token-stdin"];
  const wrongTokens = ["padpat_abc\n\nId: 1", "two words", "padpat_\u00e9"];
  const answers = await Promise.all(
    wrongTokens.map(async (wrong, i) => {
      const home = join(dir, `refused-${i}`);
      return { wrong, home, refused: await pad(args, { XDG_CONFIG_HOME: home }, wrong) };
    }),
  );
  for (const { wrong, home, refused } of answers) {
    expect(refused).toMatchObject({ code: 1, raw: "" });
    expect(refused.err).toContain("needs the token alone");
    expect(refused.err).not.toContain(wrong);
    expect(existsSync(home)).toBe(false);
  }
});

test("a list that finds nothing prints nothing, and says so on stderr", async () => {
  const none = (args: string) => pad(args.split(" "), { PAD_URL: empty.url.origin, PAD_TOKEN: "" });
  const lists = [
    ["ls", "(no notes)"],
    ["tags", "(no tags)"],
    ["properties", "(no properties)"],
    ["views", "(no views)"],
    ["spaces", "(no spaces)"],
    ["templates", "(no templates)"],
    ["recurring", "(no recurring notes)"],
    ["recurring run", "(nothing is due)"],
    ["pins", "(no pinned notes)"],
    ["shares", "(no shared notes)"],
    ["activity", "(no activity)"],
    ["trash", "(no notes or views in the trash)"],
    ["backups", "(no backups"],
    ["files", "(no files)"],
    ["docs search qqzzxx", "(no pages)"],
    ["token list", "(no personal access tokens)"],
  ] as const;
  for (const [args, words] of lists) {
    const [{ code, raw, err }, json] = await Promise.all([none(args), none(`${args} --json`)]);
    expect([args, code, raw]).toEqual([args, 0, ""]);
    expect(err).toContain(words);
    expect([args, json.code, json.err]).toEqual([args, 0, ""]);
    expect(() => JSON.parse(json.out)).not.toThrow();
  }
  // Many commands, each a process of its own.
}, 60_000);

test("the space that files use isn't one of the files", async () => {
  await Bun.write(join(dir, "plan.txt"), "the plan");
  await pad(["files", "add", "plan.txt"]);
  const { raw, err } = await pad(["files"]);
  expect(raw.trim().split("\n")).toHaveLength(1);
  expect(err).toMatch(/^8 B used of/);
});

test("files that are already removed aren't among the unused ones a script would delete", async () => {
  const row = { type: "text/plain", bytes: 1, created_at: "2026-01-01T00:00:00Z" };
  using answers = Bun.serve({
    port: 0,
    fetch: () =>
      Response.json({
        enabled: true,
        used_bytes: 1,
        quota_bytes: 1024,
        files: [{ ...row, id: "loose", name: "a.txt", used_in: [], remove_at: "2026-02-01" }],
        removed: [
          { ...row, id: "gone", name: "b.txt", removed_at: "2026-01-02", erase_at: "2026-02-02" },
        ],
      }),
  });
  const { raw, err } = await pad(["files", "--unused"], { PAD_URL: answers.url.origin });
  expect(raw).toMatch(/^loose .*\n$/);
  expect(err).toContain("Removed, and kept for the backups:\ngone ");
});

test("a link, or a note's id, is all that a command prints of what it made", async () => {
  const target = ((await api("POST", "/api/notes", { body: "# Bags" })) as Note).id;
  const from = ((await api("POST", "/api/notes", { body: "# List\n[[Bags]]" })) as Note).id;
  const shared = await pad(["share", from, "--links"]);
  expect(shared.raw).toMatch(/^http\S+\n$/);
  expect(shared.err).toContain(`Bags  (with `);

  const editor = join(dir, "editor");
  await Bun.write(editor, '#!/bin/sh\nsed -i.bak "s/Bags/Boxes/" "$1"\n');
  const edited = await pad(["edit", target, "--update-links"], {
    VISUAL: `sh ${editor}`,
  });
  expect(edited).toMatchObject({ code: 0, raw: `${target}\n`, err: "updated links in 1 note" });
  const same = await pad(["edit", target], { VISUAL: "true" });
  const drawn = await pad(["edit", target], { VISUAL: "echo a screen for" });
  expect(drawn).toMatchObject({ code: 0, raw: `${target}\n` });
  expect(drawn.err).toContain("a screen for");
  expect(same).toMatchObject({ code: 0, raw: `${target}\n`, err: "unchanged" });
});

describe("output that can't be written", () => {
  onLinux(
    "ends in one line and exit status 1, whatever the command",
    async () => {
      for (const args of [
        "ls",
        "ls --count",
        `show ${id} --body`,
        "export",
        "files get - -",
        "--help",
        "--version",
      ]) {
        const line = args.startsWith("files")
          ? `pad files get "$(pad files | cut -d' ' -f1)" - > /dev/full`
          : `pad ${args} > /dev/full`;
        const { code, err } = await shell(line, { PAD_NO_UPDATE_CHECK: "1" });
        expect([args, code]).toEqual([args, 1]);
        const said = err.split("\n").filter((words) => !/ used of /.test(words));
        expect([args, said]).toEqual([
          args,
          [expect.stringMatching(/^pad: Can't write the output: no space left on device\./)],
        ]);
      }
      const { err } = await shell("pad ls --json > /dev/full");
      expect(JSON.parse(err).error).toContain("no space left on device");
    },
    30_000,
  );

  onLinux("says the id of a token whose secret was lost, for revoking it", async () => {
    const { code, err } = await shell(
      "pad token create --name lost --scope notes:read:self > /dev/full",
    );
    expect(code).toBe(1);
    const tokenId = /Id: (\S+)/.exec(err)![1]!;
    expect((await pad(["token", "revoke", tokenId])).code).toBe(0);
  });

  onLinux("to a named file says which, for each kind of export", async () => {
    mkdirSync(join(dir, "taken.tar"));
    const cases = [
      ["/dev/full", "no space left on device"],
      ["/proc/x.json", "no such file or directory"],
      ["taken.tar", "director"],
    ] as const;
    const answers = await Promise.all(
      cases.map(async ([file, why]) => ({ file, why, ...(await pad(["export", file])) })),
    );
    for (const { file, why, code, raw, err } of answers) {
      expect([file, code, raw]).toEqual([file, 1, ""]);
      expect(err.split("\n")).toEqual([expect.stringContaining(`pad: Can't write ${file}: `)]);
      expect(err).toContain(why);
    }
    expect(readdirSync(dir).filter((name) => name.endsWith(".part"))).toEqual([]);
  });
});

onLinux(
  "a server goes on when its log can't be written, and doesn't end as a failed command",
  async () => {
    const port = await pickFreePort();
    const home = mkdtempSync(join(dir, "serve-"));
    const proc = Bun.spawn(["bash", "-c", 'exec "$BUN" "$CLI" serve > /dev/full'], {
      cwd: home,
      env: spawnEnv({
        BUN: cli[0]!,
        CLI: cli[1]!,
        HOME: home,
        XDG_CONFIG_HOME: home,
        PAD_DB: join(home, "pad.db"),
        PAD_PORT: String(port),
      }),
      stdout: "pipe",
      stderr: "pipe",
    });
    // Its first lines, which the full disk refuses, come before it answers.
    const answers = () =>
      fetch(`http://127.0.0.1:${port}/api/health`).then(
        (res) => res.ok,
        () => false,
      );
    while (proc.exitCode === null && !(await answers())) await Bun.sleep(20);
    proc.kill("SIGTERM");
    expect((await finished(proc)).err).not.toContain("Can't write the output");
  },
);

describe("a file that is saved", () => {
  const mode = (path: string) => statSync(path).mode & 0o777;

  test("makes its folder, whatever its kind", async () => {
    const files = ["new-a/deep/x.json", "new-b/deep/x.tar"];
    const answers = await Promise.all(
      files.map(async (file) => ({ file, res: await pad(["export", file]) })),
    );
    for (const { file, res } of answers) {
      expect(res).toMatchObject({ code: 0, err: expect.any(String) });
      expect(statSync(join(dir, file)).size).toBeGreaterThan(0);
    }
  });

  onLinux("leaves the old one whole when the disk fills half way", async () => {
    const file = join(dir, "limited.json");
    const cases = [
      [file, `export ${file}`],
      [`${file}.tar`, `export ${file}.tar`],
    ] as const;
    await Promise.all(cases.map(([path]) => Bun.write(path, "a good one")));
    // A limit on a file's size is met half way through, as a full disk is.
    const answers = await Promise.all(
      cases.map(async ([path, args]) => ({
        path,
        ...(await shell(`trap '' XFSZ; ulimit -f 1; pad ${args}`)),
      })),
    );
    for (const { path, code, err } of answers) {
      expect([path, code]).toEqual([path, 1]);
      expect(err).toContain(`Can't write ${path}: `);
      expect(readFileSync(path, "utf8")).toBe("a good one");
    }
    expect(readdirSync(dir).filter((name) => name.endsWith(".part"))).toEqual([]);
  });

  test.skipIf(process.platform === "win32")(
    "keeps a link a link and a private file private, and a device is written to",
    async () => {
      const real = join(dir, "private.json");
      const link = join(dir, "link.json");
      await Bun.write(real, "old");
      chmodSync(real, 0o600);
      symlinkSync(real, link);
      expect((await pad(["export", link])).code).toBe(0);
      expect(lstatSync(link).isSymbolicLink()).toBe(true);
      expect(mode(real)).toBe(0o600);
      expect(JSON.parse(readFileSync(real, "utf8")).format).toBe("pad-export");
      expect((await pad(["export", "/dev/null"])).code).toBe(0);
      expect(statSync("/dev/null").isCharacterDevice()).toBe(true);
    },
  );
});

test("an archive whose last bytes are refused as it closes doesn't replace a good one", async () => {
  const file = join(dir, "kept.tar");
  await Bun.write(file, "a good one");
  const refuses = join(dir, "refuses.ts");
  await Bun.write(
    refuses,
    `import { open } from "node:fs/promises";
const handle = await open(process.execPath);
await handle.close();
const proto = Object.getPrototypeOf(handle);
const close = proto.close;
proto.close = async function () {
  await close.call(this);
  throw new Error("EDQUOT: quota exceeded, close");
};`,
  );
  const proc = Bun.spawn([cli[0]!, "--preload", refuses, cli[1]!, "export", file], {
    env: env(),
    stdout: "pipe",
    stderr: "pipe",
  });
  expect(await finished(proc)).toMatchObject({
    code: 1,
    raw: "",
    err: `pad: Can't write ${file}: quota exceeded.`,
  });
  expect(readFileSync(file, "utf8")).toBe("a good one");
  expect(readdirSync(dir).filter((name) => name.endsWith(".part"))).toEqual([]);
});

test("a reader that leaves early ends a command in silence, its work done", async () => {
  await api("POST", "/api/notes", { body: `# Long\n${"word ".repeat(60_000)}` });
  // More than a pipe holds, so the write meets the closed end.
  const read = await shell("pad export | head -c 3");
  expect(read).toMatchObject({ code: 0, err: "" });
  const made = await shell("pad add 'kept anyway' --tag closed-pipe | true");
  expect(made).toMatchObject({ code: 0, err: "" });
  expect((await pad(["ls", "#closed-pipe", "--count"])).out).toBe("1");
});

test("a slow reader gets all of it", async () => {
  const slow = await shell("pad export | (sleep 0.5; cat)");
  expect(slow.code).toBe(0);
  expect(JSON.parse(slow.out).format).toBe("pad-export");
});

describe("control characters in a note", () => {
  test("go through a pipe as they are", async () => {
    expect((await pad(["show", id, "--body"])).raw).toBe(`${HOSTILE}\n`);
  });

  test("are marks on a terminal, in every way a note is printed", async () => {
    for (const args of [["show", id], ["show", id, "--body"], ["show", id, "--json"], ["export"]]) {
      const shown = await onTerminal(...args);
      expect([args, shown.includes("Trip")]).toEqual([args, true]);
      expect([args, shown.replaceAll("\r\n", "\n").match(/(?![\n\t])\p{Cc}/gu)]).toEqual([
        args,
        null,
      ]);
    }
    expect(await onTerminal("show", id, "--body")).toContain("^[]0;owned^[\\ red ^[[31m");
    expect(JSON.parse(await onTerminal("show", id, "--json")).body).toBe(HOSTILE);
  }, 20_000);

  test("are escaped in an error too, with --json", async () => {
    const shown = await onTerminal("views", "rm", "a\u009b2Jb", "--json");
    expect(shown).toContain("a\\u009b2Jb");
  });

  test("a line's end and a tab aren't marked, and a lone return is", () => {
    expect(marked("a\tb\r\nc\nd\re\u007f\u009b")).toBe("a\tb\r\nc\nd^Me^?<9b>");
  });
});
