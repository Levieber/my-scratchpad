import { expect, test } from "bun:test";

import { renderToStaticMarkup } from "react-dom/server";

import { NoteMarkdown } from "@/modules/editor/ui/components/note-markdown";
import type { StoredFile } from "@/modules/files/domain/schemas";
import { type NoteFiles, NoteFilesContext } from "@/modules/files/ui/components/note-file";

const file = (id: string, name: string, type: string): StoredFile => ({
  id,
  name,
  type,
  url: `/api/files/${id}`,
  bytes: 2_500_000,
  created_at: "2026-01-01T00:00:00Z",
});
const FILES = [
  file("pdf00000", "plan.pdf", "application/pdf"),
  file("zip00000", "photos.zip", "application/zip"),
  file("img00000", "tram.webp", "image/webp"),
];
const KNOWN: NoteFiles = {
  known: true,
  find: (id) => FILES.find((f) => f.id === id),
  upload: () => undefined,
  tryAgain: () => {},
};

const render = (body: string, files: NoteFiles | null = KNOWN) =>
  renderToStaticMarkup(
    <NoteFilesContext.Provider value={files}>
      <NoteMarkdown body={body} />
    </NoteFilesContext.Provider>,
  );
const cards = (html: string) => html.split('data-slot="pad-card"').length - 1;

test("a file on a line of its own is a card, whatever text is above and below it", () => {
  const html = render(
    "Before\n[plan](/api/files/pdf00000)\n[p](/api/files/zip00000)\nafter **it**",
  );
  expect(cards(html)).toBe(2);
  expect(html.replace(/<!-- -->/g, "")).toContain("PDF · 2.4 MB");
  expect(html.indexOf("Before")).toBeLessThan(html.indexOf("plan.pdf"));
  expect(html.indexOf("photos.zip")).toBeLessThan(html.indexOf("after <strong>"));
});

test("a file within a sentence stays a link in it", () => {
  const html = render("See [the plan](/api/files/pdf00000) first.");
  expect(cards(html)).toBe(0);
  expect(html).toMatch(/See <a[^>]*>the plan<\/a> first\./);
});

test("only a PDF opens in the browser, and its card says so; the rest download", () => {
  const pdf = render("[p](/api/files/pdf00000)");
  expect(pdf).toMatch(/<a [^>]*target="_blank"/);
  expect(pdf).toContain("Preview");
  const zip = render("[p](/api/files/zip00000)");
  expect(zip).toContain('download="photos.zip"');
  expect(zip).not.toContain("_blank");
  expect(zip).not.toContain("Preview");
});

test("an image shows with its words, in a list too", () => {
  for (const body of ["![Tram 28](/api/files/img00000)", "- ![Tram 28](/api/files/img00000)"]) {
    const html = render(body);
    expect(html).toMatch(/<img src="\/api\/files\/img00000" alt="Tram 28"/);
    expect(html).toMatch(/<figcaption[^>]*>Tram 28<\/figcaption>/);
    expect(html).not.toContain("<p");
  }
});

test("a file that is no image is a card even when written as one", () => {
  expect(cards(render("![plan](/api/files/pdf00000)"))).toBe(1);
});

test("an image from elsewhere, or an address that only looks like a file's, is never fetched", () => {
  for (const address of [
    "https://example.com/api/files/img00000",
    "//example.com/api/files/img00000",
    "/api/files/../notes/export",
    "/api/files/img00000?x=1",
  ])
    expect(render(`![x](${address})`)).not.toContain("<img");
});

test("a file the server doesn't have says so, once the server has answered", () => {
  const body = "[gone.pdf](/api/files/gone0000)";
  expect(render(body)).toContain("This file isn&#x27;t here");
  expect(render(body, { ...KNOWN, known: false, find: () => undefined })).toMatch(
    /<a [^>]*>gone\.pdf<\/a>/,
  );
});

test("where files aren't shown, each is only a link", () => {
  const html = render("![Tram](/api/files/img00000)\n[p](/api/files/pdf00000)", null);
  expect(html).not.toContain("<img");
  expect(cards(html)).toBe(0);
  expect(html).toContain('href="/api/files/img00000"');
});

test("a task's file keeps its box, and the boxes still tick their lines", () => {
  const html = render("- [ ] [p](/api/files/pdf00000)\n- [ ] b");
  expect(html.match(/role="checkbox"/g)).toHaveLength(2);
  expect(cards(html)).toBe(0);
});
