/** What an account's files are kept under in the bucket. */
export const filesPrefix = (userId: string) => `files/${userId}/`;

/** Under the account's own id, so nothing names another's file by the file's id alone. */
export const fileKey = (userId: string, id: string) => filesPrefix(userId) + id;
