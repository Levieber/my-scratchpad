/**
 * The most characters a note may grow to when the server writes its text: as much as a request may
 * carry. A few bytes can ask for far more than they are, by repeating what the note holds.
 */
export const MAX_GROWN_LENGTH = 2 * 1024 * 1024;
