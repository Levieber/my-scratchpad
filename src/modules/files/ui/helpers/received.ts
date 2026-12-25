// What other apps shared with this one: the service worker keeps it (public/sw.js), since the page
// isn't open yet and may have to ask for a sign-in first.
import { FILE_ENDINGS, fileTypeOf } from "@/modules/files/domain/files";

const RECEIVED = "scratchpad-received";

export type Received = { text: string; files: File[] };

/** Some apps share a photo without a name, or without its ending, and only say its type. */
const named = (file: File) => {
  if (fileTypeOf(file.name)) return file;
  const ending = FILE_ENDINGS.find((e) => fileTypeOf(`.${e}`) === file.type);
  return ending ? new File([file], `${file.name || "file"}.${ending}`, { type: file.type }) : file;
};

/** Takes it out, so of two tabs only one makes a note of it. */
export async function takeReceived(): Promise<Received[]> {
  if (!("caches" in globalThis) || !(await caches.has(RECEIVED))) return [];
  const cache = await caches.open(RECEIVED);
  const taken: Received[] = [];
  for (const key of await cache.keys()) {
    const form = await (await cache.match(key))?.formData();
    if (!form || !(await cache.delete(key))) continue;
    const said = ["title", "text", "url"].flatMap((field) => {
      const value = form.get(field);
      return typeof value === "string" && value ? [value] : [];
    });
    taken.push({
      text: said.join("\n"),
      // A form without files holds one with neither a name nor bytes.
      files: form
        .getAll("files")
        .flatMap((f) => (f instanceof File && (f.name || f.size) ? [named(f)] : [])),
    });
  }
  return taken;
}
