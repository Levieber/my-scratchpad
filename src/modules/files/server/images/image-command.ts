// The converting process: an image on its input, how it is kept on its output.
import * as Command from "effect/cli/Command";
import * as Effect from "effect/Effect";

/** Its exit code when the image is refused, the reason on its error output. */
export const REFUSED = 3;

/** Writes the type on a line, then the bytes. */
export async function convertInput() {
  // Loaded only here: every program that serves has this command, and only this process converts.
  const [{ toStored }, { ImageRefused }] = await Promise.all([
    import("./convert"),
    import("./refusal"),
  ]);
  try {
    const { bytes, type } = await toStored(await Bun.stdin.bytes());
    await Bun.write(Bun.stdout, Buffer.concat([Buffer.from(`${type}\n`), bytes]));
  } catch (error) {
    const refused = error instanceof ImageRefused;
    await Bun.write(Bun.stderr, refused ? error.reason : String(error));
    process.exitCode = refused ? REFUSED : 1;
  }
}

/** Unlisted: the server starts it for itself (image-process.ts), nobody by hand. */
export const convertImageCommand = Command.make("convert-image", {}, () =>
  Effect.promise(convertInput),
).pipe(Command.withDescription("Convert the image on stdin, for the server"), Command.unlisted);
