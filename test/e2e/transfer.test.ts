// Export and import in a real browser: the file the browser saves, the file it sends back, and
// what the page shows meanwhile.
import { afterAll, expect } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describeE2E, eventually, rail, row, settled, test, useApp } from "@test/e2e/support";
import { memoryBucket } from "@test/support";
import type { Download, Page } from "playwright-core";

import type { ExportArchive } from "@/modules/data/domain/archive";
import { packArchive } from "@/modules/data/domain/archive-files";

describeE2E("export and import", () => {
  const memory = memoryBucket();
  const app = useApp({ bucket: memory.bucket });
  const dir = mkdtempSync(join(tmpdir(), "pad-e2e-transfer-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  // `saveAs` works both with a local browser and over `chromium.connect` (`download.path()` does not).
  let savedCount = 0;
  const saved = async (download: Download) => {
    const file = join(dir, `export-${++savedCount}.json`);
    await download.saveAs(file);
    return (await Bun.file(file).json()) as ExportArchive;
  };

  const settings = async () => {
    const page = await app.open(1280, "/account/backups");
    await page.getByRole("heading", { name: "Data" }).waitFor();
    return page;
  };

  // Deleted for good: a note only in the trash keeps its id, so an import would leave it there.
  const remove = async (id: string) => {
    await fetch(new URL(`/api/notes/${id}`, app.server.url), { method: "DELETE" });
    await fetch(new URL(`/api/trash/notes/${id}`, app.server.url), { method: "DELETE" });
  };

  const importFile = (
    page: Page,
    file: string | { name: string; mimeType: string; buffer: Buffer },
  ) => page.locator('input[type="file"]').setInputFiles(file);

  test("Settings saves every note with its history, and a file without history on request", async () => {
    const note = await app.api.create({ title: "Export me", body: "first" });
    const page = await settings();

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("main").getByRole("button", { name: "Export all" }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^pad-export-\d{4}-\d{2}-\d{2}\.json$/);
    const archive = await saved(download);
    expect(archive).toMatchObject({ format: "pad-export", version: 2 });
    const exported = archive.notes.find((n) => n.id === note.id);
    expect(exported?.revisions?.length).toBeGreaterThan(0);

    await page.getByRole("checkbox", { name: "Include history" }).click();
    const [bare] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("main").getByRole("button", { name: "Export all" }).click(),
    ]);
    const without = (await saved(bare)).notes.find((n) => n.id === note.id);
    expect(without).toBeDefined();
    expect(without).not.toHaveProperty("revisions");
  });

  test("importing a saved file brings back a deleted note, and importing it again changes nothing", async () => {
    const note = await app.api.create({ title: "Come back", body: "still here" });
    const page = await settings();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("main").getByRole("button", { name: "Export all" }).click(),
    ]);
    const file = join(dir, "backup.json");
    await download.saveAs(file);
    await remove(note.id);
    expect((await fetch(new URL(`/api/notes/${note.id}`, app.server.url))).status).toBe(404);

    await importFile(page, file);
    await page.getByRole("status").filter({ hasText: "imported" }).waitFor();
    expect((await app.api.get(note.id)).body).toBe("still here");

    await importFile(page, file);
    await page.getByRole("status").filter({ hasText: "already here and left as" }).waitFor();
    // The list behind Settings is asked again after an import.
    await page.goto("/notes");
    await row(page, "Come back").waitFor();
  });

  test("notes with files are saved as a .tar, and one from another server brings its files", async () => {
    const upload = await fetch(new URL("/api/files?name=Plan.txt&id=file-plan", app.server.url), {
      method: "POST",
      body: "the plan",
    });
    expect(upload.status).toBe(201);
    const note = await app.api.create({ title: "Filed", body: "[Plan](/api/files/file-plan)" });
    const page = await settings();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("main").getByRole("button", { name: "Export all" }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^pad-export-\d{4}-\d{2}-\d{2}\.tar$/);
    const file = join(dir, "backup.tar");
    await download.saveAs(file);
    const listed = Bun.spawnSync(["tar", "-tf", file]).stdout.toString().trim().split("\n");
    expect(listed).toEqual(["pad-export.json", "files/file-plan.txt"]);

    // As from another server, whose note and file aren't here.
    const archive = (await (
      await fetch(new URL("/api/export", app.server.url))
    ).json()) as ExportArchive;
    const moved = {
      ...archive,
      notes: [{ ...archive.notes.find((n) => n.id === note.id)!, id: "note-moved" }],
      files: [{ ...archive.files[0]!, id: "file-moved" }],
    };
    const parts = packArchive(
      moved,
      async () => new Blob(["moved here"]),
      () => {},
    );
    const buffer = Buffer.from(await new Blob(await Array.fromAsync(parts)).arrayBuffer());
    await importFile(page, { name: "moved.tar", mimeType: "application/x-tar", buffer });
    await page.getByRole("status").filter({ hasText: "1 file imported" }).waitFor();
    const read = await fetch(new URL("/api/files/file-moved", app.server.url));
    expect(await read.text()).toBe("moved here");
  });

  test("a backup is imported as it was downloaded, and one cut short is told", async () => {
    const page = await settings();
    const buffer = Buffer.from(Bun.gzipSync(JSON.stringify([{ title: "From a backup" }])));
    const backup = { name: "pad-owner.json.gz", mimeType: "application/gzip", buffer };
    await importFile(page, { ...backup, buffer: buffer.subarray(0, -12) });
    await page.getByText("This file is damaged or incomplete.").waitFor();
    await importFile(page, backup);
    await page.getByRole("status").filter({ hasText: "1 note imported" }).waitFor();
  });

  test("a large file goes on by itself after a cut, and says how far it got when that doesn't help", async () => {
    const page = await settings();
    const archiveOf = async (id: string) => {
      const archive = (await (
        await fetch(new URL("/api/export", app.server.url))
      ).json()) as ExportArchive;
      const file = { id, name: "Large.txt", type: "text/plain", bytes: 0, sha256: "0".repeat(64) };
      const parts = packArchive(
        { ...archive, notes: [], files: [{ ...file, created_at: archive.exported_at }] },
        async () => new Blob(["large ".repeat(400_000)]),
        () => {},
      );
      const buffer = Buffer.from(await new Blob(await Array.fromAsync(parts)).arrayBuffer());
      return { name: "large.tar", mimeType: "application/x-tar", buffer };
    };
    let cuts = 1;
    const sent: string[] = [];
    await page.route("**/parts/*", (route) => {
      sent.push(route.request().url().split("/").at(-1)!);
      return sent.length > 1 && cuts-- > 0 ? route.abort("connectionreset") : route.fallback();
    });
    await importFile(page, await archiveOf("file-large"));
    await page.getByRole("status").filter({ hasText: "1 file imported" }).waitFor();
    expect(sent).toEqual(["0", "1", "1", "2"]);
    const read = await fetch(new URL("/api/files/file-large", app.server.url));
    expect((await read.text()).length).toBe(2_400_000);

    cuts = Infinity;
    await page.clock.install();
    await importFile(page, await archiveOf("file-later"));
    const told = page.getByRole("alert").filter({ hasText: "with 0 of 1 file sent" });
    await eventually(async () => {
      await page.clock.fastForward(8_000);
      expect(await told.isVisible()).toBe(true);
    });
  });

  test("a file that is not JSON is refused with a sentence, and nothing is sent", async () => {
    const page = await settings();
    let sent = 0;
    await page.route("**/api/import", (route) => {
      if (route.request().method() === "POST") sent++;
      return route.fallback();
    });
    await importFile(page, {
      name: "notes.json",
      mimeType: "application/json",
      buffer: Buffer.from("nope"),
    });
    await page.getByRole("alert").filter({ hasText: "not a JSON file" }).waitFor();
    expect(sent).toBe(0);
  });

  test("a file from a newer version shows the server's refusal", async () => {
    const page = await settings();
    const buffer = Buffer.from(JSON.stringify({ format: "pad-export", version: 99, notes: [] }));
    await importFile(page, { name: "future.json", mimeType: "application/json", buffer });
    await page.getByRole("alert").filter({ hasText: "up to version 2" }).waitFor();
  });

  test("a server that can't import shows no Data section at all", async () => {
    const context = await app.context();
    const page = await context.newPage();
    await page.route("**/api/import", (route) =>
      route.request().method() === "GET"
        ? route.fulfill({ status: 404, json: { error: "notFound", message: "No such endpoint" } })
        : route.fallback(),
    );
    const probed = page.waitForResponse(
      (r) => r.url().includes("/api/import") && r.request().method() === "GET",
    );
    await page.goto("/account/backups");
    await page.getByRole("heading", { name: "Account & access" }).waitFor();
    await probed;
    await settled(page);
    expect(await page.getByRole("heading", { name: "Data" }).count()).toBe(0);
    expect(await page.getByRole("button", { name: /Export/ }).count()).toBe(0);
  });

  test("the rail exports what the search lists", async () => {
    const zebra = await app.api.create({ title: "Zebra crossing", body: "stripes" });
    await app.api.create({ title: "Unrelated thing", body: "plain" });
    const page = await app.open();
    await page.getByRole("combobox", { name: "Search" }).fill("zebra");
    await row(page, "Zebra crossing").waitFor();
    await eventually(async () => expect(await row(page, "Unrelated thing").count()).toBe(0));

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      rail(page).getByRole("button", { name: "Export these" }).click(),
    ]);
    const archive = await saved(download);
    expect(archive.notes.map((n) => n.id)).toEqual([zebra.id]);
    // A subset: the user's views are not part of it.
    expect(archive.views).toEqual([]);
  });

  test("when the server can't be reached the buttons are disabled, with the reason", async () => {
    const page = await settings();
    await page.route("**/api/export*", (route) => route.abort());
    await page.getByRole("main").getByRole("button", { name: "Export all" }).click();
    await eventually(async () =>
      expect(
        await page.getByRole("main").getByRole("button", { name: "Export all" }).isDisabled(),
      ).toBe(true),
    );
    await page.getByText("Export and import need the server.").waitFor();
  });
});
