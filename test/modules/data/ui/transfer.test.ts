import { describe, expect, test } from "bun:test";

import type { ExportArchive, ImportResult } from "@/modules/data/domain/archive";
import { packArchive } from "@/modules/data/domain/archive-files";
import {
  exportFilename,
  exportPath,
  importSummary,
  readImportFile,
  tooLarge,
} from "@/modules/data/ui/helpers/transfer";

const FILE = {
  id: "file-0001",
  name: "a.txt",
  type: "text/plain",
  bytes: 5,
  sha256: "0".repeat(64),
  created_at: "2026-10-04T23:59:00.000Z",
};
const archiveOf = (files: ExportArchive["files"]): ExportArchive => ({
  format: "pad-export",
  version: 2,
  exported_at: "2026-10-04T23:59:00.000Z",
  source: { app_version: "0" },
  notes: [],
  views: [],
  pins: [],
  files,
});

const result = (over: Partial<ImportResult> = {}): ImportResult => ({
  created: 0,
  skipped: 0,
  views: { created: 0, skipped: 0 },
  pins: { created: 0, skipped: 0 },
  failed: [],
  ...over,
});

describe("what is exported", () => {
  test("the whole archive with history by default, a search and no history on request", () => {
    expect(exportPath("", true)).toBe("/api/export");
    expect(exportPath("  ", true)).toBe("/api/export");
    expect(exportPath("kind:reference #launch seo", false)).toBe(
      "/api/export?q=kind%3Areference+%23launch+seo&history=false",
    );
  });

  test("the file is named for the day it was made", () => {
    const archive = archiveOf([]);
    expect(exportFilename(archive)).toBe("pad-export-2026-10-04.json");
    expect(exportFilename(archiveOf([FILE]))).toBe("pad-export-2026-10-04.tar");
  });
});

describe("what is imported", () => {
  test("a file over what the server takes is refused before it is sent, saying by how much it may be", () => {
    expect(tooLarge(10, undefined)).toBeNull();
    expect(tooLarge(10, 10)).toBeNull();
    expect(tooLarge(11 * 1024 * 1024, 10 * 1024 * 1024)).toBe(
      "This file is 11 MB; the server takes at most 10 MB.",
    );
  });

  test("a file is read as JSON, or refused in words", async () => {
    const read = (text: string) => readImportFile(new Blob([text]), 10);
    expect(await read('{"a":1}')).toEqual({ archive: { a: 1 }, files: new Map() });
    expect(await read("[1]")).toEqual({ archive: [1], files: new Map() });
    for (const text of ["not json", ""])
      expect(await read(text)).toEqual({
        error: "This is not a JSON file. Choose one made by Export.",
      });
    expect(await read("12345678901")).toHaveProperty("error");
  });

  test("a tar is read with its files, its limit being its notes' alone; one cut short says so", async () => {
    const archive = archiveOf([FILE]);
    const data = new Blob([new Uint8Array(5000)]);
    const tar = new Blob(
      await Array.fromAsync(
        packArchive(
          archive,
          async () => data,
          () => {},
        ),
      ),
    );
    const read = await readImportFile(tar, 2000);
    if ("error" in read) throw new Error(read.error);
    expect(read.archive).toEqual(archive);
    expect([...read.files.keys()]).toEqual(["file-0001"]);
    expect(await readImportFile(tar.slice(0, 3000), 2000)).toEqual({
      error: "This file is damaged or incomplete. Export or download it again.",
    });
  });

  test("a backup is read as it was downloaded, its limit being what it holds unpacked", async () => {
    const archive = archiveOf([]);
    const text = JSON.stringify(archive);
    const backup = new Blob([Bun.gzipSync(text)]);
    expect(await readImportFile(backup, text.length)).toEqual({ archive, files: new Map() });
    expect(await readImportFile(backup, text.length - 1)).toHaveProperty("error");
    expect(await readImportFile(backup.slice(0, backup.size - 12), 2000)).toEqual({
      error: "This file is damaged or incomplete. Export or download it again.",
    });
  });

  test("the result says what was created and what was left alone, and only for the parts that had any", () => {
    expect(importSummary(result({ created: 3, skipped: 1 }))).toEqual([
      "3 notes imported, 1 already here and left as it is.",
    ]);
    expect(
      importSummary(
        result({
          created: 1,
          views: { created: 2, skipped: 0 },
          pins: { created: 1, skipped: 1 },
          activity: { created: 3, skipped: 1 },
        }),
      ),
    ).toEqual([
      "1 note imported.",
      "2 views imported.",
      "1 pin imported, 1 already here.",
      "3 activity entries imported, 1 already here.",
    ]);
  });

  test("notes that were all here already are said so, and an empty file says nothing came", () => {
    expect(importSummary(result({ skipped: 2 }))).toEqual([
      "2 notes already here and left as they are.",
    ]);
  });

  test("an import of nothing new says so", () => {
    expect(importSummary(result())).toEqual(["Nothing to import."]);
  });
});
