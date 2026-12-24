// What `pad` runs on each system when the person hasn't chosen: the program that opens a web
// address, and the editor `pad edit` falls back to.

/** The command (and its arguments) that opens `url` in the browser on `platform` (Node's name for it). */
export const openCommand = (platform: string, url: string) =>
  platform === "darwin"
    ? ["open", url]
    : // rundll32 rather than `cmd /c start`, which would read an `&` in the address as a command.
      platform === "win32"
      ? ["rundll32", "url.dll,FileProtocolHandler", url]
      : ["xdg-open", url];

/** The editor when neither $VISUAL nor $EDITOR is set. */
export const defaultEditor = (platform: string) => (platform === "win32" ? "notepad" : "vi");
