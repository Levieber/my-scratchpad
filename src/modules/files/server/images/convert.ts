// An uploaded image as it is kept: WebP, without the metadata that may say where a photo was taken.
// Run in a process of its own (image-process.ts), as what it reads is anyone's.
import { crc32, deflateSync } from "node:zlib";

import { type Gif, type GifFrame, pixelsOf, readGif } from "./gif";
import { ImageRefused, MAX_PIXELS } from "./refusal";
import { animatedWebp, cleanWebp, type WebpFrame } from "./webp";

export type StoredImage = { bytes: Uint8Array; type: string };

/** The longest side WebP can say. */
const MAX_SIDE = 16383;
/** The most pixels of all an animation's frames that are worth the seconds they take. */
const MAX_ANIMATED_PIXELS = 150_000_000;
/** The most frames: each takes time of its own, however small. */
const MAX_FRAMES = 3000;

const starts = (bytes: Uint8Array, text: string, at = 0) =>
  Buffer.from(bytes.subarray(at, at + text.length)).equals(Buffer.from(text, "latin1"));

const webp = (bytes: Uint8Array): StoredImage => ({ bytes, type: "image/webp" });

const still = (bytes: Uint8Array, options: { quality?: number; lossless?: boolean }) =>
  new Bun.Image(bytes, { maxPixels: MAX_PIXELS })
    .resize(MAX_SIDE, MAX_SIDE, { fit: "inside", withoutEnlargement: true })
    .webp(options)
    .bytes();

/** A screenshot is smaller exact, a photo saved as PNG smaller approximate. */
async function smaller(bytes: Uint8Array) {
  const exact = await still(bytes, { lossless: true });
  const close = await still(bytes, { quality: 85 });
  return webp(exact.length <= close.length ? exact : close);
}

const pngChunk = (id: string, data: Uint8Array) => {
  const body = Buffer.concat([Buffer.from(id), data]);
  const [head, tail] = [Buffer.alloc(4), Buffer.alloc(4)];
  head.writeUInt32BE(data.length);
  tail.writeUInt32BE(crc32(body));
  return Buffer.concat([head, body, tail]);
};

/** Uncompressed: it only carries pixels to Bun.Image, which takes none bare. */
function png(width: number, height: number, rows: Uint8Array) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header.set([8, 6], 8);
  return Buffer.concat([
    Buffer.from("\x89PNG\r\n\x1a\n", "latin1"),
    pngChunk("IHDR", header),
    pngChunk("IDAT", deflateSync(rows, { level: 0 })),
    pngChunk("IEND", new Uint8Array()),
  ]);
}

/**
 * The frame as WebP places it: one at an odd place starts a pixel earlier, that pixel transparent.
 * Undefined for one whose pixels can't be told.
 */
async function frameOf(frame: GifFrame): Promise<WebpFrame | undefined> {
  const pixels = pixelsOf(frame);
  if (!pixels) return undefined;
  const { palette, transparent } = frame;
  const [left, top] = [frame.x & 1, frame.y & 1];
  const [width, height] = [frame.width + left, frame.height + top];
  // Each row starts with the byte naming its filter, which is none.
  const stride = 1 + width * 4;
  const rows = new Uint8Array(stride * height);
  for (let y = 0, i = 0; y < frame.height; y++)
    for (let x = 0; x < frame.width; x++, i++) {
      const colour = pixels[i]!;
      if (colour === transparent) continue;
      if (colour * 3 >= palette.length) return undefined;
      const at = (y + top) * stride + 1 + (x + left) * 4;
      rows[at] = palette[colour * 3]!;
      rows[at + 1] = palette[colour * 3 + 1]!;
      rows[at + 2] = palette[colour * 3 + 2]!;
      rows[at + 3] = 255;
    }
  return {
    x: frame.x - left,
    y: frame.y - top,
    width,
    height,
    duration: frame.duration,
    clears: frame.disposal === "clear",
    still: await still(png(width, height, rows), { lossless: true }),
  };
}

/**
 * What stays a GIF: one that takes too long, or that WebP can't show as it is, as when it goes back
 * a frame or clears the pixel added to one.
 */
const staysGif = ({ width, height, frames }: Gif) =>
  frames.length > MAX_FRAMES ||
  frames.reduce((sum, f) => sum + f.width * f.height, 0) > MAX_ANIMATED_PIXELS ||
  frames.some(
    (f) =>
      f.disposal === "restore" ||
      (f.disposal === "clear" && ((f.x | f.y) & 1) !== 0) ||
      f.width === 0 ||
      f.height === 0 ||
      f.x + f.width > width ||
      f.y + f.height > height ||
      Math.max(width, height) > MAX_SIDE,
  );

/** The animation as WebP, pixel for pixel; undefined when it can't be, and stays the GIF it is. */
async function animated(gif: Gif) {
  if (staysGif(gif)) return undefined;
  const frames: WebpFrame[] = [];
  for (const each of gif.frames) {
    const frame = await frameOf(each);
    if (!frame) return undefined;
    frames.push(frame);
  }
  return animatedWebp(gif, frames);
}

async function kept(bytes: Uint8Array): Promise<StoredImage> {
  if (starts(bytes, "GIF8")) {
    const gif = readGif(bytes);
    if (gif.frames.length === 1) return smaller(bytes);
    const converted = await animated(gif);
    return converted ? webp(converted) : { bytes, type: "image/gif" };
  }
  if (starts(bytes, "RIFF") && starts(bytes, "WEBP", 8)) {
    const clean = cleanWebp(bytes);
    // Kept as it was encoded, but only once it is known to decode.
    if (!clean.animated) await still(clean.bytes, { quality: 1 });
    return webp(clean.bytes);
  }
  if (starts(bytes, "\x89PNG")) {
    // An animated PNG says so before its first picture, the only one Bun.Image would keep.
    const data = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const animation = data.indexOf("acTL");
    if (animation > 0 && animation < data.indexOf("IDAT")) {
      await still(bytes, { quality: 1 });
      return { bytes, type: "image/png" };
    }
    return smaller(bytes);
  }
  if (starts(bytes, "\xff\xd8\xff")) return webp(await still(bytes, { quality: 85 }));
  throw new ImageRefused("unreadable");
}

/** How `bytes` are kept, by what they hold whatever their name says; refused with `ImageRefused`. */
export const toStored = (bytes: Uint8Array) =>
  kept(bytes).catch((error: unknown) => {
    if (error instanceof ImageRefused) throw error;
    const tooMany =
      error instanceof Error && "code" in error && error.code === "ERR_IMAGE_TOO_MANY_PIXELS";
    throw new ImageRefused(tooMany ? "pixels" : "unreadable");
  });
