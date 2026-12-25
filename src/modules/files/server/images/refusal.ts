/** The most pixels an image, or an animation's canvas, may have: each takes four bytes to decode. */
export const MAX_PIXELS = 50_000_000;

/** An image that can't be kept: not one of the kinds read, damaged, or past `MAX_PIXELS`. */
export class ImageRefused extends Error {
  constructor(readonly reason: "unreadable" | "pixels") {
    super(reason);
  }
}

/** Refuses a size before anything is decoded to it: a small file can claim an enormous one. */
export const checkSize = (width: number, height: number) => {
  if (!(width > 0 && height > 0)) throw new ImageRefused("unreadable");
  if (width * height > MAX_PIXELS) throw new ImageRefused("pixels");
};
