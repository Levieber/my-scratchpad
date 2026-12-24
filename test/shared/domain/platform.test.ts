import { expect, test } from "bun:test";

import { defaultEditor, openCommand } from "@/shared/domain/platform";

test("opens the browser with each system's own program", () => {
  const url = "http://127.0.0.1:7777/?a=1&b=2";
  expect(openCommand("linux", url)).toEqual(["xdg-open", url]);
  expect(openCommand("darwin", url)).toEqual(["open", url]);
  expect(openCommand("win32", url)).toEqual(["rundll32", "url.dll,FileProtocolHandler", url]);
});

test("edits in Notepad on Windows when no editor is set, vi elsewhere", () => {
  expect(defaultEditor("win32")).toBe("notepad");
  expect(defaultEditor("linux")).toBe("vi");
  expect(defaultEditor("darwin")).toBe("vi");
});
