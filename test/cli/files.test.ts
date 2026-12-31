// `pad files` as a person or an agent runs it: a file into a note, what is there, and out again.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { finished } from "@test/cli/support";
import { apiOn, memoryBucket, ROOT, spawnEnv, type TestServer, testServer } from "@test/support";

import type { Note } from "@/shared/domain/domain";

const PIXEL = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");
const LARGE = new Uint8Array(2.5 * 1024 ** 2).map((_, i) => (i * 7 + (i >> 11)) % 251);

describe("pad files", () => {
  const dir = mkdtempSync(join(tmpdir(), "pad-files-"));
  let server: TestServer;
  beforeAll(async () => {
    server = await testServer({ bucket: memoryBucket().bucket });
    writeFileSync(join(dir, "Plan [v2].txt"), "the plan");
    writeFileSync(join(dir, "shot.png"), await new Bun.Image(PIXEL).png().bytes());
    writeFileSync(join(dir, "large.pdf"), LARGE);
    writeFileSync(join(dir, "run.exe"), "x");
  });
  afterAll(async () => {
    await server.stop();
    rmSync(dir, { recursive: true, force: true });
  });

  const pad = (...args: string[]) =>
    finished(
      Bun.spawn([process.execPath, join(ROOT, "src/cli.ts"), ...args], {
        cwd: dir,
        env: spawnEnv({ PAD_URL: server.url.origin, HOME: dir, XDG_CONFIG_HOME: dir }),
        stdout: "pipe",
        stderr: "pipe",
      }),
    );
  const noteWith = (body: string) =>
    apiOn(server.url)("POST", "/api/notes", { body }) as Promise<Note>;
  const bodyOf = async (id: string) =>
    ((await apiOn(server.url)("GET", `/api/notes/${id}`)) as Note).body;

  test("adds files to a note, which then lists only its own", async () => {
    const note = await noteWith("# Trip");
    const [added, other] = await Promise.all([
      pad("files", "add", "Plan [v2].txt", "shot.png", "--note", note.id),
      pad("files", "add", "large.pdf"),
    ]);
    expect(added).toMatchObject({ code: 0, err: "" });
    expect(other.out).toMatch(/^\[large\.pdf\]\(\/api\/files\/[0-9a-f]{32}\)$/);
    expect(await bodyOf(note.id)).toMatch(
      /^# Trip\n\[Plan \\\[v2\\\]\.txt\]\(\/api\/files\/[\w-]+\)\n!\[shot\]\(\/api\/files\/[\w-]+\)$/,
    );
    const [its, all] = await Promise.all([pad("files", "--note", note.id), pad("files")]);
    expect(its.out).toContain("Plan [v2].txt");
    expect(its.out).toContain("shot.webp");
    expect(its.out).not.toContain("large.pdf");
    expect(all.out).toContain("large.pdf  (2.5 MB, now)");
  });

  test("a file added again is the same file, so a command cut short can be repeated, and comes back whole", async () => {
    const both = [await pad("files", "add", "large.pdf"), await pad("files", "add", "large.pdf")];
    expect(both[1]!.out).toBe(both[0]!.out);
    const address = /\((\/api\/files\/[\w-]+)\)/.exec(both[0]!.out)![1]!;
    expect((await pad("files", "get", address, "back.pdf")).out).toBe("saved back.pdf");
    expect(Buffer.compare(readFileSync(join(dir, "back.pdf")), LARGE)).toBe(0);
  });

  test("an image says what it shows", async () => {
    const [one, two] = await Promise.all([
      pad("files", "add", "shot.png", "--alt", "The login\nscreen"),
      pad("files", "add", "shot.png", "large.pdf", "--alt", "x"),
    ]);
    expect(one.out).toStartWith("![The login screen](/api/files/");
    expect(two).toMatchObject({ code: 1, out: "" });
  });

  test("saving under the file's own name never replaces what is here", async () => {
    const { out } = await pad("files", "add", "Plan [v2].txt");
    const id = /files\/([\w-]+)/.exec(out)![1]!;
    writeFileSync(join(dir, "Plan [v2].txt"), "changed since");
    const [refused, piped] = await Promise.all([
      pad("files", "get", id),
      pad("files", "get", id, "-"),
    ]);
    expect(refused).toMatchObject({ code: 1 });
    expect(readFileSync(join(dir, "Plan [v2].txt"), "utf8")).toBe("changed since");
    expect(piped.out).toBe("the plan");
  });

  test("says what uses each file, and deletes only one no note shows", async () => {
    const note = await noteWith("# Lease");
    writeFileSync(join(dir, "lease.txt"), "signed");
    writeFileSync(join(dir, "loose.txt"), "by mistake");
    const [used] = JSON.parse(
      (await pad("files", "add", "lease.txt", "--note", note.id, "--json")).out,
    ).files;
    const loose = (await pad("files", "add", "loose.txt")).out;
    expect((await pad("files")).out).toMatch(/lease\.txt {2}\(6 B, now\) {2}in Lease/);
    const unused = (await pad("files", "--unused")).out;
    expect(unused).toMatch(/loose\.txt {2}\(10 B, now\) {2}unused, removed \d{4}-\d\d-\d\d/);
    expect(unused).not.toContain("lease.txt");

    expect(await pad("files", "rm", used.id)).toMatchObject({
      code: 1,
      err: expect.stringContaining("take it out of the note first"),
    });
    expect((await pad("files", "rm", loose)).out).toContain("for good");
    expect((await pad("files", "--unused")).out).not.toContain("loose.txt");
    // Seven commands in turn, each a process of its own: a busy machine needs over 5 s.
  }, 30_000);

  test("what can't be added is said, and nothing of it is left", async () => {
    const kept = async () => {
      const { files, used_bytes } = await apiOn(server.url)("GET", "/api/files");
      return [used_bytes, ...files.map((f: { id: string }) => f.id)];
    };
    const before = await kept();
    writeFileSync(join(dir, "new.txt"), "new");
    const [refused, gone, lost, never] = await Promise.all([
      pad("files", "add", "run.exe"),
      pad("files", "add", "gone.txt"),
      pad("files", "add", "new.txt", "--note", "no-such-note"),
      pad("files", "get", "no-such-file"),
    ]);
    expect([refused.code, gone.code, lost.code, never.code]).toEqual([1, 1, 1, 1]);
    expect(refused.err).toContain("This type of file can't be attached; use jpg");
    expect(gone.err).toContain("Can't read gone.txt.");
    expect(lost.err).toContain("Note not found");
    expect(never.err).toContain("File not found");
    expect(await kept()).toEqual(before);
  });

  test("an id with a path in it reaches no other endpoint", async () => {
    const note = await noteWith("# Must stay");
    const inside = `../notes/${note.id}`;
    const answers = await Promise.all([
      pad("files", "rm", inside),
      pad("files", "get", inside, "taken"),
    ]);
    for (const refused of answers) {
      expect(refused).toMatchObject({ code: 1, raw: "" });
      expect(refused.err).toContain("File not found");
    }
    expect(await bodyOf(note.id)).toBe("# Must stay");
  });
});
