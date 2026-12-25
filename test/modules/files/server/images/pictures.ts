// Pictures made and read back for the converter's tests: a GIF written from known pixels, and a
// WebP animation played to what each frame shows.
import { inflateSync } from "node:zlib";

/** A colour's place in the palette, or null for a pixel that shows what is under it. */
export type Pixel = number | null;
export type Frame = {
  x: number;
  y: number;
  width: number;
  height: number;
  pixels: Pixel[];
  disposal?: 0 | 1 | 2 | 3;
  delay?: number;
};
export type Picture = {
  width: number;
  height: number;
  frames: Frame[];
  repeats?: number;
  interlaced?: boolean;
};

const CLEAR_COLOUR = 7;
export const COLOURS = [0xff0000, 0x00ff00, 0x0000ff, 0xffff00, 0x123456, 0xffffff, 0x000000, 0];
const u16 = (n: number) => [n & 255, n >> 8];

/** GIF's compression: each run of pixels seen before becomes one code. */
function compress(pixels: readonly number[], bits: number) {
  const [clear, end] = [1 << bits, (1 << bits) + 1];
  const out: number[] = [];
  let [held, count, size] = [0, 0, bits + 1];
  const put = (code: number) => {
    held |= code << count;
    for (count += size; count >= 8; count -= 8, held >>>= 8) out.push(held & 255);
  };
  let seen = new Map<string, number>();
  let next = end + 1;
  put(clear);
  let run = "";
  const codeOf = (key: string) => seen.get(key) ?? Number(key);
  for (const pixel of pixels) {
    const longer = run === "" ? `${pixel}` : `${run},${pixel}`;
    if (run === "" || seen.has(longer)) {
      run = longer;
      continue;
    }
    put(codeOf(run));
    if (next < 4096) {
      seen.set(longer, next++);
      if (next > 1 << size && size < 12) size++;
    } else {
      put(clear);
      seen = new Map();
      [next, size] = [end + 1, bits + 1];
    }
    run = `${pixel}`;
  }
  put(codeOf(run));
  put(end);
  if (count) out.push(held & 255);
  return out;
}

const blocks = (data: readonly number[]) => {
  const out: number[] = [];
  for (let i = 0; i < data.length; i += 255) {
    const part = data.slice(i, i + 255);
    out.push(part.length, ...part);
  }
  return [...out, 0];
};

export function gifOf({ width, height, frames, repeats, interlaced = false }: Picture) {
  const out = [...Buffer.from("GIF89a"), ...u16(width), ...u16(height), 0x82, 0, 0];
  for (const colour of COLOURS) out.push(colour >> 16, (colour >> 8) & 255, colour & 255);
  if (repeats !== undefined)
    out.push(0x21, 0xff, 11, ...Buffer.from("NETSCAPE2.0"), 3, 1, ...u16(repeats), 0);
  for (const f of frames) {
    const see = f.pixels.includes(null) ? 1 : 0;
    out.push(0x21, 0xf9, 4, ((f.disposal ?? 1) << 2) | see, ...u16(f.delay ?? 10), CLEAR_COLOUR, 0);
    out.push(0x2c, ...u16(f.x), ...u16(f.y), ...u16(f.width), ...u16(f.height));
    out.push(interlaced ? 0x40 : 0, 3);
    const rows = Array.from({ length: f.height }, (_, y) =>
      f.pixels.slice(y * f.width, (y + 1) * f.width).map((p) => p ?? CLEAR_COLOUR),
    );
    const order = interlaced
      ? [
          ...rows.filter((_, y) => y % 8 === 0),
          ...rows.filter((_, y) => y % 8 === 4),
          ...rows.filter((_, y) => y % 4 === 2),
          ...rows.filter((_, y) => y % 2 === 1),
        ]
      : rows;
    out.push(...blocks(compress(order.flat(), 3)));
  }
  return new Uint8Array([...out, 0x3b]);
}

type Shown = (number | null)[];

const paint = (
  canvas: Shown,
  width: number,
  f: { x: number; y: number; width: number; height: number },
  at: (i: number) => number | null | undefined,
) => {
  for (let i = 0; i < f.width * f.height; i++) {
    const colour = at(i);
    if (colour !== undefined)
      canvas[(f.y + Math.floor(i / f.width)) * width + f.x + (i % f.width)] = colour;
  }
};

/** What each frame of the picture shows, as GIF's rules say. */
export function shownBy({ width, height, frames }: Picture): Shown[] {
  const canvas: Shown = Array.from({ length: width * height }, () => null);
  return frames.map((f) => {
    const under = [...canvas];
    paint(canvas, width, f, (i) => {
      const pixel = f.pixels[i];
      return pixel === null || pixel === undefined ? undefined : COLOURS[pixel]!;
    });
    const shown = [...canvas];
    if (f.disposal === 2) paint(canvas, width, f, () => null);
    if (f.disposal === 3) canvas.splice(0, canvas.length, ...under);
    return shown;
  });
}

/** The colours of a still picture Bun.Image reads, null where it is transparent. */
export async function pixelsIn(bytes: Uint8Array) {
  const png = Buffer.from(await new Bun.Image(bytes).png().bytes());
  const parts: Buffer[] = [];
  let [width, height, channels] = [0, 0, 4];
  for (let at = 8; at < png.length;) {
    const length = png.readUInt32BE(at);
    const id = png.toString("latin1", at + 4, at + 8);
    if (id === "IHDR") {
      width = png.readUInt32BE(at + 8);
      height = png.readUInt32BE(at + 12);
      channels = png[at + 17] === 6 ? 4 : 3;
    }
    if (id === "IDAT") parts.push(png.subarray(at + 8, at + 8 + length));
    at += length + 12;
  }
  const raw = inflateSync(Buffer.concat(parts));
  const stride = width * channels;
  const rows = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++)
    for (let i = 0; i < stride; i++) {
      const filter = raw[y * (stride + 1)]!;
      const left = i >= channels ? rows[y * stride + i - channels]! : 0;
      const up = y ? rows[(y - 1) * stride + i]! : 0;
      const corner = y && i >= channels ? rows[(y - 1) * stride + i - channels]! : 0;
      const guess = left + up - corner;
      const [a, b, c] = [left, up, corner].map((n) => Math.abs(guess - n)) as [
        number,
        number,
        number,
      ];
      const paeth = a <= b && a <= c ? left : b <= c ? up : corner;
      const add = [0, left, up, (left + up) >> 1, paeth][filter]!;
      rows[y * stride + i] = raw[y * (stride + 1) + 1 + i]! + add;
    }
  const pixels = Array.from({ length: width * height }, (_, i) => {
    const at = i * channels;
    if (channels === 4 && rows[at + 3] === 0) return null;
    return (rows[at]! << 16) | (rows[at + 1]! << 8) | rows[at + 2]!;
  });
  return { width, height, pixels };
}

const chunksIn = (bytes: Uint8Array, from: number) => {
  const view = Buffer.from(bytes);
  const found: { id: string; data: Buffer }[] = [];
  for (let at = from; at < view.length;) {
    const length = view.readUInt32LE(at + 4);
    found.push({
      id: view.toString("latin1", at, at + 4),
      data: view.subarray(at + 8, at + 8 + length),
    });
    at += 8 + length + (length & 1);
  }
  return found;
};

/** A WebP animation as a browser plays it: what each frame shows, for how long, how many times. */
export async function play(webp: Uint8Array) {
  const chunks = chunksIn(webp, 12);
  const header = chunks.find(({ id }) => id === "VP8X")!.data;
  const [width, height] = [header.readUIntLE(4, 3) + 1, header.readUIntLE(7, 3) + 1];
  const canvas: Shown = Array.from({ length: width * height }, () => null);
  const shown: Shown[] = [];
  const durations: number[] = [];
  for (const { id, data } of chunks) {
    if (id !== "ANMF") continue;
    const place = {
      x: data.readUIntLE(0, 3) * 2,
      y: data.readUIntLE(3, 3) * 2,
      width: data.readUIntLE(6, 3) + 1,
      height: data.readUIntLE(9, 3) + 1,
    };
    const body = data.subarray(16);
    const head = Buffer.from("RIFF\0\0\0\0WEBP");
    head.writeUInt32LE(body.length + 4, 4);
    const still = await pixelsIn(Buffer.concat([head, body]));
    if (still.width !== place.width || still.height !== place.height)
      throw new Error("a frame isn't the size it says");
    paint(canvas, width, place, (i) => still.pixels[i] ?? undefined);
    shown.push([...canvas]);
    durations.push(data.readUIntLE(12, 3));
    if (data[15]! & 1) paint(canvas, width, place, () => null);
  }
  return {
    width,
    height,
    shown,
    durations,
    plays: chunks.find(({ id }) => id === "ANIM")!.data.readUInt16LE(4),
  };
}
