// What a file may be and what it is called. Without Effect, so the PWA can check one before
// sending it.

/** The most one file may hold, and an account's files together, unless the operator says otherwise. */
export const DEFAULT_FILE_LIMITS = { maxBytes: 10 * 1024 * 1024, quotaBytes: 1024 ** 3 };
export type FileLimits = typeof DEFAULT_FILE_LIMITS;

/**
 * What can be attached, by the ending of its name: browsers and `curl` often send no type, or a
 * wrong one. HTML and SVG are absent because they can run code. JPEG is first because Safari on a
 * Mac turns a picked HEIC photo into the first image type here, and as a PNG one is often over the
 * limit.
 */
export const FILE_TYPES = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  pdf: "application/pdf",
  txt: "text/plain",
  md: "text/markdown",
  csv: "text/csv",
  json: "application/json",
  zip: "application/zip",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
} as const;

export const FILE_ENDINGS = Object.keys(FILE_TYPES);

/** The type `name` ends in, or undefined for one that can't be attached. */
export const fileTypeOf = (name: string): string | undefined => {
  const ending = /\.([^.]+)$/.exec(name)?.[1]?.toLowerCase() ?? "";
  return Object.hasOwn(FILE_TYPES, ending)
    ? FILE_TYPES[ending as keyof typeof FILE_TYPES]
    : undefined;
};

/** Images are converted when they arrive (files/server/images/), and shown rather than saved. */
export const isImageType = (type: string) => type.startsWith("image/");

/**
 * What a browser shows instead of saving: an image, and a PDF in the browser's own viewer. Neither
 * can run anything as a page of this site.
 */
export const opensInBrowser = (type: string) => isImageType(type) || type === FILE_TYPES.pdf;

export const FILE_NAME_MAX = 255;

/** `name` with the ending of `type`, once an image has become another kind than it was sent as. */
export const namedAs = (name: string, type: string) => {
  if (fileTypeOf(name) === type) return name;
  const ending = `.${FILE_ENDINGS.find((e) => fileTypeOf(`.${e}`) === type)}`;
  return (
    name
      .slice(0, name.lastIndexOf("."))
      .slice(0, FILE_NAME_MAX - ending.length)
      .toWellFormed() + ending
  );
};

// Direction overrides can make `exe.pdf` of a name ending in something else.
const NOT_IN_A_NAME = /[\p{Cc}/\\\u202a-\u202e\u2066-\u2069]/u;

export const isFileName = (name: string) =>
  name.trim() !== "" && name.length <= FILE_NAME_MAX && !NOT_IN_A_NAME.test(name);

/** Files are sent in parts of this size: what a cut connection can cost. */
export const PART_BYTES = 1024 ** 2;

export const partsOf = (bytes: number, partBytes: number) => Math.ceil(bytes / partBytes);

/** The size of part `part`, counted from 0; undefined when there is none. */
export const partSize = (bytes: number, partBytes: number, part: number) =>
  Number.isInteger(part) && part >= 0 && part < partsOf(bytes, partBytes)
    ? Math.min(partBytes, bytes - part * partBytes)
    : undefined;

/** Where a file is read: what a note's markdown holds. */
export const filePath = (id: string) => `/api/files/${id}`;

/**
 * What shows a file in a note: an image, with what it shows in words, or a link to anything else.
 * Agents read only this text, so an image without any is named by its file.
 */
export const fileMarkdown = (
  { id, name, type }: { id: string; name: string; type: string },
  alt = isImageType(type) ? name.slice(0, name.lastIndexOf(".")) : name,
) => {
  const words = alt.replace(/\s+/g, " ").replace(/[\\[\]]/g, "\\$&");
  return `${isImageType(type) ? "!" : ""}[${words}](${filePath(id)})`;
};

/** How long a file nothing mentions is still listed and opened. */
export const UNUSED_DAYS = 30;

/** How long a file the database doesn't know waits for an import to bring it back. */
export const STRAY_DAYS = 30;

/** The file `address` reads, or undefined when it leads elsewhere. */
export const fileIdIn = (address: string | undefined) =>
  /^\/api\/files\/([A-Za-z0-9_-]{8,64})$/.exec(address ?? "")?.[1];

/** The ids of the files a note's text mentions, as a link, an image or an address on its own. */
export const filesIn = (text: string) =>
  Array.from(text.matchAll(/\/api\/files\/([A-Za-z0-9_-]{8,64})(?![A-Za-z0-9_-])/g), (m) => m[1]!);

/**
 * Whether any of `texts` mentions a file. An address is read as long as it can be, so an id that
 * markdown runs on from (`_/api/files/<id>_`) still counts: a wrong yes only keeps a file longer.
 */
export const mentionedIn = (texts: Iterable<string>) => {
  const found = new Set<string>();
  for (const text of texts)
    for (const [, run] of text.matchAll(/\/api\/files\/([A-Za-z0-9_-]+)/g)) found.add(run!);
  const runs = [...found];
  return (id: string) => found.has(id) || runs.some((run) => run.startsWith(id));
};

/**
 * The header that says what a browser does with a file (RFC 6266): shows it (`opensInBrowser`) or
 * saves it. `filename*` is its name as it is, `filename` for a program that
 * reads only ASCII.
 */
export const disposition = (name: string, type: string) => {
  const ascii = name.replace(/[^\w. -]/g, "_");
  const encoded = encodeURIComponent(name).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `${opensInBrowser(type) ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
};
