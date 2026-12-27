// The tar format (POSIX ustar), as much of it as an export needs: plain files with short names, so
// any system's own tools can open one. For a browser as for `pad`, so on Blobs alone, which are
// read where they are and not held whole in memory.

const BLOCK = 512;
const TYPE = 156;
const MAGIC = 257;
/** Entries that aren't a file's bytes: a directory, and the notes other programs' tars add. */
const FILE = new Set(["0", "\0"]);

/** The archive is cut short, or its bytes were changed. */
export class DamagedFile extends Error {}

const padding = (size: number) => (BLOCK - (size % BLOCK)) % BLOCK;

const checksum = (header: Uint8Array) =>
  // Its own eight bytes count as spaces.
  header.reduce((sum, byte, i) => sum + (i >= 148 && i < 156 ? 32 : byte), 0);

function headerOf(name: string, size: number, modified: Date) {
  const header = new Uint8Array(BLOCK);
  const put = (at: number, text: string) => header.set(new TextEncoder().encode(text), at);
  const octal = (at: number, digits: number, value: number) =>
    put(at, value.toString(8).padStart(digits, "0"));
  put(0, name);
  octal(100, 7, 0o644);
  octal(108, 7, 0);
  octal(116, 7, 0);
  octal(124, 11, size);
  octal(136, 11, Math.floor(modified.getTime() / 1000));
  put(TYPE, "0");
  put(MAGIC, "ustar\x0000");
  octal(148, 6, checksum(header));
  put(154, "\0 ");
  return header;
}

export type TarEntry = { name: string; data: Blob };

/** The pieces of a tar in order, one entry at a time, for whoever writes or joins them. */
export async function* tarOf(entries: AsyncIterable<TarEntry>, modified: Date) {
  for await (const { name, data } of entries) {
    if (new TextEncoder().encode(name).length > 100) throw new Error(`too long a name: ${name}`);
    yield new Blob([headerOf(name, data.size, modified), data, new Uint8Array(padding(data.size))]);
  }
  yield new Blob([new Uint8Array(BLOCK * 2)]);
}

const textAt = (header: Uint8Array, at: number, length: number) =>
  new TextDecoder().decode(header.subarray(at, at + length)).replace(/\0.*$/s, "");
const octalAt = (header: Uint8Array, at: number, length: number) => {
  const text = textAt(header, at, length).trim();
  return /^[0-7]+$/.test(text) ? Number.parseInt(text, 8) : Number.NaN;
};

export const isTar = async (file: Blob) => (await file.slice(MAGIC, MAGIC + 5).text()) === "ustar";

/** Each file in it by its name, its bytes left where they are until read. */
export async function readTar(file: Blob): Promise<Map<string, Blob>> {
  const found = new Map<string, Blob>();
  for (let at = 0; at < file.size;) {
    const header = new Uint8Array(await file.slice(at, at + BLOCK).arrayBuffer());
    if (header.every((byte) => byte === 0)) return found;
    const size = octalAt(header, 124, 12);
    at += BLOCK;
    if (
      header.length < BLOCK ||
      octalAt(header, 148, 8) !== checksum(header) ||
      Number.isNaN(size) ||
      at + size > file.size
    )
      throw new DamagedFile();
    if (FILE.has(String.fromCharCode(header[TYPE]!))) {
      const folder = textAt(header, 345, 155);
      const name = `${folder && `${folder}/`}${textAt(header, 0, 100)}`;
      found.set(name.replace(/^\.\//, ""), file.slice(at, at + size));
    }
    at += size + padding(size);
  }
  // It ends with empty blocks: without them, some of it is missing.
  throw new DamagedFile();
}
