// Writing to stdout and to a terminal's screen, for every command. Bun's console drops a failed
// write in silence, so a script would go on believing that it saved what it asked for.
import { writeSync } from "node:fs";
import { isatty } from "node:tty";

const STDOUT = 1;
const STDERR = 2;
/** How long to let a slow reader empty its pipe before trying again, in ms. */
const PIPE_FULL_WAIT = 5;

const codeOf = (error: unknown) => (error as NodeJS.ErrnoException | undefined)?.code;

/** The system's own words for what went wrong, without its code or the call that failed. */
export const systemWords = (error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  return /^[A-Z][A-Z0-9_]*: ([^,]+)/.exec(message)?.[1] ?? message;
};

let closed = false;
let lost: string | undefined;

/**
 * Writes to stdout as it is, and never fails: a command that is changing things goes on when nobody
 * reads it any more. A reader that left (`| head -1`) is no error. Any other failure is kept for
 * `lostOutput` to say at the end.
 */
export const writeOut = (data: string | Uint8Array) => {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  let written = 0;
  while (!closed && written < bytes.length)
    try {
      written += writeSync(STDOUT, bytes, written);
    } catch (error) {
      const code = codeOf(error);
      if (code === "EAGAIN") {
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, PIPE_FULL_WAIT);
        continue;
      }
      closed = true;
      // Windows says EOF for a pipe whose reader left.
      if (code !== "EPIPE" && code !== "EOF")
        lost = `Can't write the output: ${systemWords(error)}. If the command changes something, that was done all the same.`;
    }
};

/** Why some of the output is missing, said once; undefined when it was all written or not wanted. */
export const lostOutput = () => {
  const said = lost;
  lost = undefined;
  return said;
};

// Every control character but a tab and a line's end (`\n` or `\r\n`).
const CONTROL = /(?![\t\n]|\r\n)\p{Cc}/gu;

/**
 * Text with its control characters as marks (`^[`, `<9b>`), as `less` shows them. Someone else may
 * have written it, and a terminal would obey them: they rewrite lines and change its title
 * (https://cwe.mitre.org/data/definitions/150.html).
 */
export const marked = (text: string) =>
  text.replace(CONTROL, (char) => {
    const code = char.charCodeAt(0);
    return code < 0x80 ? `^${String.fromCharCode(code ^ 0x40)}` : `<${code.toString(16)}>`;
  });

/** The same for JSON, which still reads as the same JSON: it escapes only those below a space. */
const markedJson = (json: string) =>
  json.replace(CONTROL, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`);

/** Whether someone reads stdout on a screen, and no program does. */
export const onScreen = () => isatty(STDOUT);
/** Text for stdout: safe for a terminal, and as it is through a pipe. */
export const forStdout = (text: string) => (isatty(STDOUT) ? marked(text) : text);
export const jsonForStdout = (json: string) => (isatty(STDOUT) ? markedJson(json) : json);
/** A file's bytes: only a terminal needs them to be text. */
export const bytesForStdout = (bytes: Uint8Array) =>
  isatty(STDOUT) ? marked(new TextDecoder().decode(bytes)) : bytes;
export const jsonForStderr = (json: string) => (isatty(STDERR) ? markedJson(json) : json);
export const forStderr = (text: string) => (isatty(STDERR) ? marked(text) : text);
