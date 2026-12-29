/** What `text_hidden` says of a note, for the clients that speak only English. */
export const textHidden = (title: string) =>
  `Right now, a link to "${title}" shows a visitor none of its text: a block in it can't be taken out safely.`;

/** Which note to name where only one fits: the one shared, or else the first that it shows. */
export const hiddenFirst = <T extends { id: string }>(id: string, hidden: readonly T[] = []) =>
  hidden.find((note) => note.id === id) ?? hidden[0];
