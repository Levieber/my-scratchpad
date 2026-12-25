// Files in the Write view: what is dragged over it, and the text that shows one.

/** Whether files are dragged, and not a piece of text. */
export const holdsFiles = (data: DataTransfer) => data.types.includes("Files");

/** `body` without what shows the file `id`, given up before it was sent, and the gap it leaves. */
export const withoutFile = (body: string, id: string) => {
  const shown = String.raw`!?\[(?:\\.|[^\]\\])*\]\(/api/files/${id}\)`;
  return body.replace(new RegExp(String.raw`^${shown}\n{0,2}|\n{0,2}${shown}`), "");
};
