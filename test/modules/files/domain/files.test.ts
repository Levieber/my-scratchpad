import { describe, expect, test } from "bun:test";

import {
  disposition,
  FILE_ENDINGS,
  fileTypeOf,
  isFileName,
  namedAs,
} from "@/modules/files/domain/files";

describe("what can be attached", () => {
  test("a name's ending decides its type, in any case", () => {
    expect(fileTypeOf("Report.PDF")).toBe("application/pdf");
    expect(fileTypeOf("a.b.csv")).toBe("text/csv");
  });

  test("a type that can run code, and a name that says no type, can't be", () => {
    for (const name of ["a.html", "a.svg", "a.js", "pdf", "a.", "a.constructor", "a.pdf.exe"])
      expect([name, fileTypeOf(name)]).toEqual([name, undefined]);
  });

  test("JPEG is asked for first: Safari on a Mac makes a HEIC photo the first image type it reads", () => {
    expect(FILE_ENDINGS[0]).toBe("jpg");
  });

  test("a name holds no path, line break or change of writing direction", () => {
    for (const name of ["", "  ", "../a.pdf", "a\\b.pdf", "a\r\nb.pdf", "a\u202efdp.exe.pdf"])
      expect([name, isFileName(name)]).toEqual([name, false]);
    expect(isFileName("Relatório (final) 👩‍💻.pdf")).toBe(true);
    expect(isFileName(`${"a".repeat(252)}.pdf`)).toBe(false);
  });
});

test("the download's header keeps any name whole without letting it end the value", () => {
  expect(disposition(`a"; x='é*.pdf`, "application/pdf")).toBe(
    `inline; filename="a__ x____.pdf"; filename*=UTF-8''a%22%3B%20x%3D%27%C3%A9%2A.pdf`,
  );
});

test("an image is shown and anything else saved", () => {
  expect(disposition("a.webp", "image/webp")).toStartWith("inline;");
  // A PDF opens in the browser's own viewer; what a page could be made of never opens.
  expect(disposition("a.pdf", "application/pdf")).toStartWith("inline;");
  expect(disposition("a.txt", "text/plain")).toStartWith("attachment;");
});

test("a converted image's name says what it became, and any other name stays", () => {
  expect(namedAs("my.photo.JPG", "image/webp")).toBe("my.photo.webp");
  expect(namedAs("really a gif.png", "image/gif")).toBe("really a gif.gif");
  expect(namedAs("a.jpeg", "image/jpeg")).toBe("a.jpeg");
  expect(isFileName(namedAs(`${"a".repeat(251)}.jpg`, "image/webp"))).toBe(true);
});
