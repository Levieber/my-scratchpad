// Which of a run's pictures look different from the ones already there. Chrome draws one screen a
// shade apart from run to run (the edge of a curve, a line's shadow), so bytes can't tell.
import { existsSync } from "node:fs";

import { chromium } from "playwright-core";

import { findChrome } from "./chrome";

/**
 * A picture looks different when more than `PIXELS` of its pixels have a colour (0–255) more than
 * `SHADE` away. Noise is a handful of pixels; a badge's text moved by one is over a hundred.
 */
const SHADE = 24;
const PIXELS = 20;

const read = async (file: string) => Buffer.from(await Bun.file(file).bytes()).toString("base64");

/** For each pair of PNG files, whether they look different; a missing one does. */
export async function lookDifferent(pairs: readonly (readonly [string, string])[]) {
  const browser = await chromium.launch({ executablePath: findChrome()! });
  try {
    const page = await browser.newPage();
    return await Promise.all(
      pairs.map(async ([was, is]) => {
        if (!existsSync(was)) return true;
        return page.evaluate(
          async ([a, b, shade, limit]) => {
            // Runs in the page, which has nothing of this module.
            // oxlint-disable-next-line unicorn/consistent-function-scoping
            const pixels = async (data: string) => {
              const image = new Image();
              image.src = `data:image/png;base64,${data}`;
              await image.decode();
              const canvas = new OffscreenCanvas(image.width, image.height).getContext("2d")!;
              canvas.drawImage(image, 0, 0);
              return canvas.getImageData(0, 0, image.width, image.height);
            };
            const [x, y] = await Promise.all([pixels(a), pixels(b)]);
            if (x.width !== y.width || x.height !== y.height) return true;
            const off = new Set<number>();
            for (const [i, value] of x.data.entries())
              if (Math.abs(value - y.data[i]!) > shade) off.add(i >> 2);
            return off.size > limit;
          },
          [await read(was), await read(is), SHADE, PIXELS] as const,
        );
      }),
    );
  } finally {
    await browser.close();
  }
}
