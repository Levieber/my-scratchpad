import { expect, test } from "bun:test";

import { withoutFile } from "@/modules/editor/ui/helpers/file-edit";
import { fileMarkdown } from "@/modules/files/domain/files";

test("giving up a file takes its line along and leaves the rest as it was", () => {
  const shown = fileMarkdown({ id: "file0001", name: "a [1] \\ b.png", type: "image/png" });
  const other = "[plan](/api/files/file0002)";
  expect(withoutFile(`before\n\n${shown}\n\nafter`, "file0001")).toBe("before\n\nafter");
  expect(withoutFile(`${shown}\n\n${other}`, "file0001")).toBe(other);
  expect(withoutFile(`${other}\n\n${shown}`, "file0001")).toBe(other);
  expect(withoutFile(shown, "file0001")).toBe("");
  expect(withoutFile("no file", "file0001")).toBe("no file");
});
