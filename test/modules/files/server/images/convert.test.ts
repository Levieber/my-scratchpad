// What an uploaded image becomes, compared pixel by pixel with what it was.
import { describe, expect, test } from "bun:test";

import { law } from "@test/laws";
import * as fc from "fast-check";

import { toStored } from "@/modules/files/server/images/convert";

import { type Frame, gifOf, type Picture, pixelsIn, type Pixel, play, shownBy } from "./pictures";

const full = (width: number, height: number, pixel: (i: number) => Pixel): Frame => ({
  x: 0,
  y: 0,
  width,
  height,
  pixels: Array.from({ length: width * height }, (_, i) => pixel(i)),
});
/** A picture with nothing smooth in it. */
const speckled = (i: number) => (i * i + (i >> 3) * 5) % 6;
const refusal = (bytes: Uint8Array) => toStored(bytes).then(String, (e: Error) => e.message);
const chunk = (id: string, data: Uint8Array) => {
  const size = Buffer.alloc(4);
  size.writeUInt32LE(data.length);
  return Buffer.concat([Buffer.from(id), size, data, Buffer.alloc(data.length & 1)]);
};

const SIDE = 9;
const frame = fc
  .record({
    x: fc.nat(SIDE - 1),
    y: fc.nat(SIDE - 1),
    right: fc.nat(SIDE - 1),
    bottom: fc.nat(SIDE - 1),
    disposal: fc.constantFrom(0 as const, 1 as const, 2 as const),
    delay: fc.nat(500),
    pixels: fc.array(fc.option(fc.nat(6), { freq: 3 }), {
      minLength: SIDE * SIDE,
      maxLength: SIDE * SIDE,
    }),
  })
  .map(({ x, y, right, bottom, pixels, ...rest }): Frame => {
    const [width, height] = [Math.max(1, SIDE - x - right), Math.max(1, SIDE - y - bottom)];
    return { ...rest, x, y, width, height, pixels: pixels.slice(0, width * height) };
  });

law<Picture, void, "odd-place" | "see-through" | "cleared" | "kept-gif">("an animated GIF", {
  statement:
    "As WebP it shows in each frame exactly what the GIF did, for as long and as many times; one it can't show so stays the same GIF.",
  authority: "docs/architecture.md, Images are converted in a process of their own",
  limits: "Small canvases of eight colours; a colour table of a frame's own is an example below.",
  inputs: fc.record({
    width: fc.constant(SIDE),
    height: fc.constant(SIDE),
    frames: fc.array(frame, { minLength: 2, maxLength: 5 }),
    repeats: fc.nat(3),
    interlaced: fc.boolean(),
  }),
  states: ["odd-place", "see-through", "cleared", "kept-gif"],
  constructed: [
    {
      name: "a frame at an odd place over another",
      enters: ["odd-place", "see-through"],
      input: {
        width: SIDE,
        height: SIDE,
        frames: [
          full(SIDE, SIDE, speckled),
          { x: 3, y: 5, width: 3, height: 2, pixels: [1, null, 2, null, 3, 4] },
        ],
      },
    },
    {
      name: "a frame cleared before the next",
      enters: ["cleared"],
      input: {
        width: SIDE,
        height: SIDE,
        frames: [
          { x: 2, y: 4, width: 2, height: 2, pixels: [1, 2, 3, 4], disposal: 2 },
          { x: 0, y: 0, width: 1, height: 1, pixels: [5] },
        ],
      },
    },
    {
      name: "a frame at an odd place, cleared",
      enters: ["kept-gif"],
      input: {
        width: SIDE,
        height: SIDE,
        frames: [
          full(SIDE, SIDE, speckled),
          { x: 1, y: 0, width: 2, height: 2, pixels: [1, 2, 3, 4], disposal: 2 },
        ],
      },
    },
  ],
  check: async (picture, reach) => {
    const gif = gifOf(picture);
    const { bytes, type } = await toStored(gif);
    const odd = (f: Frame) => ((f.x | f.y) & 1) === 1;
    if (picture.frames.some((f) => odd(f) && f.disposal === 2)) {
      expect(type).toBe("image/gif");
      expect(bytes).toEqual(gif);
      reach("kept-gif");
      return;
    }
    expect(type).toBe("image/webp");
    const played = await play(bytes);
    expect(played.shown).toEqual(shownBy(picture));
    expect(played.durations).toEqual(picture.frames.map((f) => (f.delay ?? 10) * 10));
    const { repeats } = picture;
    expect(played.plays).toBe(repeats === undefined ? 1 : repeats && repeats + 1);
    if (picture.frames.some(odd)) reach("odd-place");
    if (picture.frames.some((f) => f.pixels.includes(null))) reach("see-through");
    if (picture.frames.some((f) => f.disposal === 2)) reach("cleared");
  },
});

describe("animations", () => {
  test("a frame with more pixels than the code table holds is read whole", async () => {
    let seed = 1;
    const noise = () => (seed = (seed * 48271) % 2147483647) % 7;
    const picture = {
      width: 200,
      height: 150,
      frames: [full(200, 150, noise), full(200, 150, noise)],
    };
    expect((await play((await toStored(gifOf(picture))).bytes)).shown).toEqual(shownBy(picture));
  });

  test("one of so many frames that converting would hold up everyone else's stays a GIF", async () => {
    const dot = full(1, 1, () => 1);
    const gif = gifOf({ width: 1, height: 1, frames: Array.from({ length: 3001 }, () => dot) });
    expect((await toStored(gif)).type).toBe("image/gif");
  });

  test("a frame that goes back to the one before stays a GIF", async () => {
    const gif = gifOf({
      width: 4,
      height: 4,
      frames: [full(4, 4, () => 1), { ...full(4, 4, () => 2), disposal: 3 }],
    });
    expect(await toStored(gif)).toEqual({ bytes: gif, type: "image/gif" });
  });

  test("an animated WebP keeps every frame and loses what says where it was made", async () => {
    const picture = { width: 4, height: 4, frames: [full(4, 4, () => 1), full(4, 4, () => 2)] };
    const { bytes } = await toStored(gifOf(picture));
    const told = Buffer.concat([
      bytes,
      chunk("EXIF", Buffer.from("GPS 1,2")),
      chunk("XMP ", Buffer.from("me")),
    ]);
    told[20]! |= 0x0c;
    told.writeUInt32LE(told.length - 8, 4);
    const kept = await toStored(told);
    expect(kept).toEqual({ bytes, type: "image/webp" });
  });

  test("an animated PNG stays one, as converting it would keep a single frame", async () => {
    const still = Buffer.from(
      await new Bun.Image(gifOf({ width: 2, height: 2, frames: [full(2, 2, () => 1)] }))
        .png()
        .bytes(),
    );
    const png = Buffer.concat([
      still.subarray(0, 33),
      Buffer.from("\0\0\0\0acTL\0\0\0\0", "latin1"),
      still.subarray(33),
    ]);
    expect((await toStored(png)).type).toBe("image/png");
    expect((await toStored(still)).type).toBe("image/webp");
  });
});

describe("still images", () => {
  const drawing = gifOf({ width: 40, height: 30, frames: [full(40, 30, speckled)] });

  test("a PNG of few colours is kept exactly", async () => {
    const png = await new Bun.Image(drawing).png().bytes();
    const { bytes, type } = await toStored(png);
    expect(type).toBe("image/webp");
    expect(await pixelsIn(bytes)).toEqual(await pixelsIn(png));
  });

  test("a photo turned by its camera is stored upright, and without where it was taken", async () => {
    const jpeg = Buffer.from(await new Bun.Image(drawing).jpeg().bytes());
    // EXIF saying "turn it a quarter to the right", with a note beside it.
    const tiff = Buffer.concat([
      Buffer.from("MM\0\x2a\0\0\0\x08\0\x01\x01\x12\0\x03\0\0\0\x01\0\x06\0\0\0\0\0\0", "latin1"),
      Buffer.from("GPS-SECRET"),
    ]);
    const exif = Buffer.concat([Buffer.from("Exif\0\0"), tiff]);
    const size = Buffer.alloc(2);
    size.writeUInt16BE(exif.length + 2);
    const photo = Buffer.concat([
      jpeg.subarray(0, 2),
      Buffer.from([0xff, 0xe1]),
      size,
      exif,
      jpeg.subarray(2),
    ]);
    const { bytes } = await toStored(photo);
    expect(Buffer.from(bytes).includes("GPS-SECRET")).toBe(false);
    const { width, height } = await new Bun.Image(bytes).metadata();
    expect([width, height]).toEqual([30, 40]);
  });

  test("a WebP isn't encoded again, only cleaned", async () => {
    const { bytes } = await toStored(await new Bun.Image(drawing).png().bytes());
    expect((await toStored(bytes)).bytes).toEqual(bytes);
  });
});

describe("what is refused", () => {
  test("bytes that are no image, whatever they start like", async () => {
    for (const text of [
      "",
      "hello",
      "<svg onload=alert(1)>",
      "GIF89a",
      "\x89PNG",
      "RIFF1234WEBP",
      "RIFF\0\0\0\0WEBPVP8X\xff\xff\xff\x7f",
    ])
      expect([text, await refusal(Buffer.from(text, "latin1"))]).toEqual([text, "unreadable"]);
  });

  test("an image cut short", async () => {
    const png = await new Bun.Image(
      gifOf({ width: 40, height: 30, frames: [full(40, 30, speckled)] }),
    )
      .png()
      .bytes();
    expect(await refusal(png.subarray(0, png.length / 2))).toBe("unreadable");
  });

  test("a small file that claims an enormous picture, before any of it is decoded", async () => {
    const gif = gifOf({ width: 2, height: 2, frames: [full(2, 2, () => 1), full(2, 2, () => 2)] });
    gif.set([0xff, 0xff, 0xff, 0xff], 6);
    expect(await refusal(gif)).toBe("pixels");
    const png = Buffer.from(
      await new Bun.Image(gifOf({ width: 2, height: 2, frames: [full(2, 2, () => 1)] }))
        .png()
        .bytes(),
    );
    png.writeUInt32BE(60_000, 16);
    png.writeUInt32BE(60_000, 20);
    expect(await refusal(png)).toBe("pixels");
  });
});
