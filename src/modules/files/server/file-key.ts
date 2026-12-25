/** Where files are in the bucket; `backups/` is the backups' (data/server/backups.ts). */
export const FILES = "files/";

/** Where the parts of files on their way are, each under the file they make. */
export const UPLOADS = "uploads/";
export const partKey = (userId: string, id: string, part: number) =>
  `${UPLOADS}${userId}/${id}/${part}`;

/** What an account's files are kept under in the bucket. */
export const filesPrefix = (userId: string) => `${FILES}${userId}/`;

/** Under the account's own id, so nothing names another's file by the file's id alone. */
export const fileKey = (userId: string, id: string) => filesPrefix(userId) + id;

/** Whose file a key is; undefined for one no file is ever kept under. */
export const readFileKey = (key: string) => {
  const [, user_id, id] = /^files\/([^/]+)\/([^/]+)$/.exec(key) ?? [];
  return user_id && id ? { user_id, id } : undefined;
};

/** The file a part's key belongs to. */
export const readPartKey = (key: string) => {
  const [, user_id, id] = /^uploads\/([^/]+)\/([^/]+)\/\d+$/.exec(key) ?? [];
  return user_id && id ? { user_id, id } : undefined;
};
