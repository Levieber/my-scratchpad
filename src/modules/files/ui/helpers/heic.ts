// HEIC, the photos of Apple's devices, is opened by the browser or not at all: its compression,
// HEVC, is patented, so the server has no decoder for it (docs/storage.md). Safari has the system's.
import { namedAs } from "@/modules/files/domain/files";

/** The most pixels a canvas holds on every device of Apple's; past it, some give a blank picture. */
const MAX_PIXELS = 4096 * 4096;

export const isHeic = (name: string) => /\.hei[cf]$/i.test(name);

async function asJpeg(file: File) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const { naturalWidth: width, naturalHeight: height } = image;
    const scale = Math.min(1, Math.sqrt(MAX_PIXELS / (width * height)));
    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(width * scale);
    canvas.height = Math.floor(height * scale);
    canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
    const jpeg = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, "image/jpeg", 0.92);
    });
    return jpeg ? new File([jpeg], namedAs(file.name, jpeg.type), { type: jpeg.type }) : file;
  } catch {
    // A browser that can't open it: `chooseFiles` refuses it, saying what to do.
    return file;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** `files`, with the HEIC photos this browser can open as JPEG. One at a time, as each is large. */
export async function heicAsJpeg(files: readonly File[]) {
  const ready: File[] = [];
  for (const file of files) ready.push(isHeic(file.name) ? await asJpeg(file) : file);
  return ready;
}

/**
 * The endings a file picker offers besides those kept. Never in Safari, nor in any browser of an
 * iPhone, all of them Apple's inside: not asked for HEIC, they hand its photos over as JPEG.
 */
export const pickedAsHeic = () => (/Apple/.test(navigator.vendor) ? [] : ["heic", "heif"]);
