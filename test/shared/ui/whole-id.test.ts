import { expect, test } from "bun:test";

import { renderToStaticMarkup } from "react-dom/server";

import { t } from "@/shared/ui/helpers/lang";
import { wholeId } from "@/shared/ui/helpers/whole-id";

const shown = (words: string) => renderToStaticMarkup(wholeId(words));

test("the request's id is one piece, with every word as it was", () => {
  const words = `It failed: Internal error ${t.shell.requestId("a7-b_c-1")}. Try again`;
  expect(shown(words)).toMatch(/\(request <span class="[^"]+">a7-b_c-1\)<\/span>\. Try again$/);
  expect(shown(words).replace(/<[^>]+>/g, "")).toBe(words);
});

test("words with no id are left alone", () => {
  expect(shown("Note not found")).toBe("Note not found");
});
