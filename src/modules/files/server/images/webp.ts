// WebP's container (RIFF): its chunks read, written, and cleaned of what the picture doesn't need.
import { checkSize, ImageRefused } from "./refusal";

type Chunk = { id: string; data: Uint8Array };

/** One frame of an animation: `x` and `y` are even, as the format can't say an odd place. */
export type WebpFrame = {
  x: number;
  y: number;
  width: number;
  height: number;
  /** How long it shows, in milliseconds. */
  duration: number;
  /** Whether its rectangle is cleared before the next frame. */
  clears: boolean;
  /** The frame as a still WebP. */
  still: Uint8Array;
};

// The first byte of VP8X says what the file holds.
const ANIMATED = 0x02;
const HAS_ALPHA = 0x10;
const HAS_METADATA = 0x08 | 0x04;

// The picture and its colours. EXIF and XMP are left out: they may say where a photo was taken.
const PICTURE = new Set(["VP8X", "ICCP", "ANIM", "ANMF", "ALPH", "VP8 ", "VP8L"]);

const u24 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255];

const pack = ({ id, data }: Chunk) => {
  const head = Buffer.alloc(8);
  head.write(id, "latin1");
  head.writeUInt32LE(data.length, 4);
  return Buffer.concat([head, data, Buffer.alloc(data.length & 1)]);
};

const file = (chunks: readonly Chunk[]) =>
  pack({ id: "RIFF", data: Buffer.concat([Buffer.from("WEBP"), ...chunks.map(pack)]) });

function chunksOf(bytes: Uint8Array): Chunk[] {
  const view = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunks: Chunk[] = [];
  for (let at = 12; at + 8 <= view.length;) {
    const length = view.readUInt32LE(at + 4);
    if (at + 8 + length > view.length) throw new ImageRefused("unreadable");
    chunks.push({
      id: view.toString("latin1", at, at + 4),
      data: bytes.subarray(at + 8, at + 8 + length),
    });
    at += 8 + length + (length & 1);
  }
  return chunks;
}

/** The file without its metadata, and whether it is an animation. The picture isn't re-encoded. */
export function cleanWebp(bytes: Uint8Array): { bytes: Uint8Array; animated: boolean } {
  const chunks = chunksOf(bytes).filter(({ id }) => PICTURE.has(id));
  const header = chunks.find(({ id }) => id === "VP8X");
  if (!header) return { bytes: file(chunks), animated: false };
  if (header.data.length < 10) throw new ImageRefused("unreadable");
  const data = Uint8Array.from(header.data);
  const side = (at: number) => (data[at]! | (data[at + 1]! << 8) | (data[at + 2]! << 16)) + 1;
  checkSize(side(4), side(7));
  const animated = (data[0]! & ANIMATED) !== 0;
  if (animated && !chunks.some(({ id }) => id === "ANMF")) throw new ImageRefused("unreadable");
  data[0]! &= ~HAS_METADATA;
  return { bytes: file(chunks.map((c) => (c === header ? { id: c.id, data } : c))), animated };
}

/** An animation of `frames`, each over the last, played `plays` times (0: for ever). */
export const animatedWebp = (
  { width, height, plays }: { width: number; height: number; plays: number },
  frames: readonly WebpFrame[],
) =>
  file([
    {
      id: "VP8X",
      data: new Uint8Array([ANIMATED | HAS_ALPHA, 0, 0, 0, ...u24(width - 1), ...u24(height - 1)]),
    },
    { id: "ANIM", data: new Uint8Array([0, 0, 0, 0, plays & 255, plays >> 8]) },
    ...frames.map((f) => ({
      id: "ANMF",
      data: Buffer.concat([
        new Uint8Array([
          ...u24(f.x / 2),
          ...u24(f.y / 2),
          ...u24(f.width - 1),
          ...u24(f.height - 1),
          ...u24(f.duration),
          f.clears ? 1 : 0,
        ]),
        ...chunksOf(f.still)
          .filter(({ id }) => id === "ALPH" || id === "VP8 " || id === "VP8L")
          .map(pack),
      ]),
    })),
  ]);
