// GIF read frame by frame, which Bun.Image can't: it decodes the first frame only, and without its
// place on the canvas.
import { checkSize, ImageRefused } from "./refusal";

export type GifFrame = {
  x: number;
  y: number;
  width: number;
  height: number;
  /** How long it shows, in milliseconds. */
  duration: number;
  /** What happens to its rectangle before the next frame. */
  disposal: "keep" | "clear" | "restore";
  /** The colour that shows what is under it, if any. */
  transparent: number | undefined;
  /** Red, green and blue of each colour. */
  palette: Uint8Array;
  interlaced: boolean;
  /** Compressed, after the size of its first codes. */
  codeSize: number;
  data: Uint8Array;
};

export type Gif = {
  width: number;
  height: number;
  /** How many times it plays; 0 for ever. */
  plays: number;
  frames: GifFrame[];
};

const COLOUR_TABLE = 0x80;
const EXTENSION = 0x21;
const IMAGE = 0x2c;
const END = 0x3b;
const GRAPHIC_CONTROL = 0xf9;
const APPLICATION = 0xff;

export function readGif(bytes: Uint8Array): Gif {
  let at = 6;
  const byte = () => {
    const value = bytes[at++];
    if (value === undefined) throw new ImageRefused("unreadable");
    return value;
  };
  const number = () => byte() | (byte() << 8);
  const take = (length: number) => {
    if (at + length > bytes.length) throw new ImageRefused("unreadable");
    return bytes.subarray(at, (at += length));
  };
  const palette = (flags: number) =>
    flags & COLOUR_TABLE ? take(3 << ((flags & 7) + 1)) : undefined;
  const blocks = () => {
    const found: Uint8Array[] = [];
    for (let length = byte(); length; length = byte()) found.push(take(length));
    return found;
  };

  const width = number();
  const height = number();
  checkSize(width, height);
  const flags = byte();
  at += 2;
  const shared = palette(flags);
  const frames: GifFrame[] = [];
  let plays = 1;
  let control: Uint8Array | undefined;

  // Many files end without the byte that says so; what they hold is whole.
  while (at < bytes.length) {
    const kind = byte();
    if (kind === END) break;
    if (kind === EXTENSION) {
      const label = byte();
      const [first, second] = blocks();
      if (label === GRAPHIC_CONTROL && first && first.length >= 4) control = first;
      if (label === APPLICATION && first && second && second.length >= 3) {
        const name = Buffer.from(first).toString("latin1");
        // It says how many times to repeat, which is one less than how many times it plays.
        const repeats = second[1]! | (second[2]! << 8);
        if (name === "NETSCAPE2.0" || name === "ANIMEXTS1.0")
          plays = repeats && Math.min(repeats + 1, 0xffff);
      }
      continue;
    }
    if (kind !== IMAGE) throw new ImageRefused("unreadable");
    const [x, y, w, h] = [number(), number(), number(), number()];
    const own = byte();
    const colours = palette(own) ?? shared;
    const codeSize = byte();
    const data = Buffer.concat(blocks());
    if (!colours) throw new ImageRefused("unreadable");
    const disposal = ((control?.[0] ?? 0) >> 2) & 7;
    frames.push({
      x,
      y,
      width: w,
      height: h,
      duration: control ? (control[1]! | (control[2]! << 8)) * 10 : 0,
      disposal: disposal === 2 ? "clear" : disposal === 3 ? "restore" : "keep",
      transparent: control && control[0]! & 1 ? control[3]! : undefined,
      palette: colours,
      interlaced: (own & 0x40) !== 0,
      codeSize,
      data,
    });
    control = undefined;
  }
  if (!frames.length) throw new ImageRefused("unreadable");
  return { width, height, plays, frames };
}

const MAX_CODES = 4096;

/** Each pixel's colour, by its place in the palette; undefined when the data doesn't fill it. */
export function pixelsOf({ width, height, interlaced, codeSize, data }: GifFrame) {
  if (codeSize < 1 || codeSize > 8) return undefined;
  const pixels = new Uint8Array(width * height);
  const clear = 1 << codeSize;
  const end = clear + 1;
  // Each code stands for the pixels of an earlier one and one more.
  const before = new Uint16Array(MAX_CODES);
  const last = new Uint8Array(MAX_CODES);
  const length = new Uint16Array(MAX_CODES);
  for (let code = 0; code < clear; code++) {
    last[code] = code;
    length[code] = 1;
  }
  let [size, next, previous] = [codeSize + 1, end + 1, -1];
  let [held, bits, written] = [0, 0, 0];

  for (const value of data) {
    held |= value << bits;
    bits += 8;
    while (bits >= size) {
      const code = held & ((1 << size) - 1);
      held >>>= size;
      bits -= size;
      if (code === clear) {
        [size, next, previous] = [codeSize + 1, end + 1, -1];
        continue;
      }
      if (code === end || written === pixels.length)
        return written === pixels.length ? done() : undefined;
      if (code > next || (code === next && previous < 0)) return undefined;
      // The one code that may be used before it is known: the previous, then its own first pixel.
      const known = code < next;
      const from = known ? code : previous;
      const count = length[from]!;
      let walk = from;
      for (let i = written + count - 1; i >= written; i--) {
        if (i < pixels.length) pixels[i] = last[walk]!;
        walk = before[walk]!;
      }
      const first = pixels[written]!;
      written += count;
      if (!known && written < pixels.length) pixels[written++] = first;
      if (previous >= 0 && next < MAX_CODES) {
        before[next] = previous;
        last[next] = first;
        length[next] = length[previous]! + 1;
        next++;
        if (next === 1 << size && size < 12) size++;
      }
      previous = code;
      if (written > pixels.length) return undefined;
    }
  }
  return written === pixels.length ? done() : undefined;

  function done() {
    if (!interlaced) return pixels;
    const rows = new Uint8Array(pixels.length);
    let row = 0;
    for (const [start, step] of [
      [0, 8],
      [4, 8],
      [2, 4],
      [1, 2],
    ] as const)
      for (let y = start; y < height; y += step, row++)
        rows.set(pixels.subarray(row * width, (row + 1) * width), y * width);
    return rows;
  }
}
