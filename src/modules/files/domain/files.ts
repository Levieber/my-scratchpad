// What a file may be and what it is called. Without Effect, so the PWA can check one before
// sending it.

/** The most one file may hold, and an account's files together, unless the operator says otherwise. */
export const DEFAULT_FILE_LIMITS = { maxBytes: 10 * 1024 * 1024, quotaBytes: 1024 ** 3 };
export type FileLimits = typeof DEFAULT_FILE_LIMITS;

/**
 * What can be attached, by the ending of its name: browsers and `curl` often send no type, or a
 * wrong one. HTML and SVG are absent because they can run code.
 */
export const FILE_TYPES = {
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

export const FILE_NAME_MAX = 255;

// Direction overrides can make `exe.pdf` of a name ending in something else.
const NOT_IN_A_NAME = /[\p{Cc}/\\\u202a-\u202e\u2066-\u2069]/u;

export const isFileName = (name: string) =>
  name.trim() !== "" && name.length <= FILE_NAME_MAX && !NOT_IN_A_NAME.test(name);

/** Where a file is read: what a note's markdown holds. */
export const filePath = (id: string) => `/api/files/${id}`;

/**
 * The header that has a file saved under its own name (RFC 6266): `filename*` for the name as it
 * is, `filename` for a program that reads only ASCII.
 */
export const attachment = (name: string) => {
  const ascii = name.replace(/[^\w. -]/g, "_");
  const encoded = encodeURIComponent(name).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
};
