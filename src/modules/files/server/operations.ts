// The operations on files: what each takes, answers and refuses.
import { jsonSchema } from "@/modules/docs/server/api/from-domain";
import { described, operation } from "@/modules/docs/server/api/operation";
import { idParam, json, linkHeader } from "@/modules/docs/server/api/parts";
import { FILE_ENDINGS, UNUSED_DAYS } from "@/modules/files/domain/files";
import { FileList, NewUpload, StoredFile, Upload } from "@/modules/files/domain/schemas";
import { NOTE_ID } from "@/shared/domain/ids";
import { ruled } from "@/shared/domain/rules";

const UNREACHABLE = "The bucket didn't answer (filesUnavailable)";
const NO_BUCKET = "The server has no bucket to keep files in (filesDisabled)";
const binary = { schema: { type: "string", format: "binary" } };

export const listFiles = operation({
  id: "listFiles",
  summary: "Your files, newest first, how much space they use and what may be uploaded",
  description: `Each says which notes use it. One no note, saved version or trashed note has mentioned for ${UNUSED_DAYS} days is removed: it is then in \`removed\`, opens no more, and its bytes stay until no backup can list it.`,
  parameters: [
    {
      name: "note",
      in: "query",
      schema: { type: "string" },
      description: "The id of a note: only the files its text shows or links to now",
    },
  ],
  gives: { status: 200, what: "The files and the limits", as: FileList },
  refuses: { 404: "No note has this id (noteNotFound)" },
});

export const uploadFile = operation({
  id: "uploadFile",
  summary: "Upload a file to use in a note",
  description: `The body is the file's bytes. Its name decides its type, whatever Content-Type says: ${FILE_ENDINGS.join(", ")}. An image is converted to WebP, without its metadata, and its name follows; an animated one that WebP can't show exactly stays as it is. Repeating an upload with the same id and bytes answers 200 with the same file. Refer to it in a note with its url: \`[name](/api/files/{id})\`, or \`![what it shows](/api/files/{id})\` for an image.`,
  parameters: [
    {
      name: "name",
      in: "query",
      required: true,
      schema: { type: "string" },
      description: "The file's name, ending included",
    },
    {
      name: "id",
      in: "query",
      schema: { type: "string", pattern: NOTE_ID.source },
      description: "Chosen by the client, so a retry never makes a second file; made up without it",
    },
  ],
  gives: { status: 201, what: "The stored file", as: StoredFile, location: "The file" },
  refuses: {
    400: "No usable name or id, no bytes, or an image that can't be read (invalidParam, emptyFile, imageUnreadable)",
    409: "The id is another file's, or the account's space is full (fileExists, fileQuotaReached)",
    413: "Larger than one file may be, in bytes or an image's pixels (fileTooLarge)",
    415: "A type that can't be attached (fileTypeRefused)",
    502: UNREACHABLE,
    503: NO_BUCKET,
  },
});

const NO_UPLOAD = "No upload of yours under way has this id (uploadNotFound)";

export const startUpload = operation({
  id: "startUpload",
  summary: "Start sending a file in parts, or go on with one that was cut",
  description:
    "For a file worth not sending twice. Send each part in `missing`, in any order, then complete it. Every step may be repeated; the same id, sha256 and size go on where the upload stopped. What nobody has sent a part of for a day is given up.",
  takes: NewUpload,
  rules: { body: ruled("newUpload"), id: ruled("id") },
  gives: { status: 201, what: "What is left to send", as: Upload, location: "The upload" },
  refuses: {
    400: "Not the id, name, size and sha256 of a file (invalidBody, invalidParam)",
    409: "The id is another file's, or the account's space is full (fileExists, fileQuotaReached)",
    413: "Larger than one file may be (fileTooLarge)",
    502: UNREACHABLE,
    503: NO_BUCKET,
  },
});

export const readUpload = operation({
  id: "readUpload",
  summary: "What is left to send of a file sent in parts",
  parameters: [idParam],
  gives: { status: 200, what: "The parts still missing", as: Upload },
  refuses: { 404: NO_UPLOAD },
});

const cancelUpload = operation({
  id: "cancelUpload",
  summary: "Give up an upload and the room it takes",
  parameters: [idParam],
  gives: { status: 204, what: "Given up" },
  refuses: { 404: NO_UPLOAD },
});

export const sendPart = operation({
  id: "sendPart",
  summary: "Send one part of a file",
  description: "The body is the part's bytes: `part_bytes` of them, or what is left for the last.",
  parameters: [
    idParam,
    {
      name: "part",
      in: "path",
      required: true,
      schema: { type: "integer", minimum: 0 },
      description: "Counted from 0",
    },
  ],
  gives: { status: 200, what: "What is left to send", as: Upload },
  refuses: {
    400: "The file has no such part, or this isn't its size (invalidParam, invalidBody)",
    404: NO_UPLOAD,
    502: UNREACHABLE,
    503: NO_BUCKET,
  },
});

export const completeUpload = operation({
  id: "completeUpload",
  summary: "Make the parts sent into a file",
  description: "What it does with an image and what it answers are as for `POST /api/files`.",
  parameters: [idParam],
  gives: { status: 201, what: "The stored file", as: StoredFile, location: "The file" },
  refuses: {
    400: "An image that can't be read, which ends the upload (imageUnreadable)",
    404: NO_UPLOAD,
    409: "Parts are missing, or they don't make the file announced: ask what is missing and send it (uploadIncomplete, uploadDamaged); or the space is full (fileQuotaReached)",
    413: "An image of too many pixels, which ends the upload (fileTooLarge)",
    502: UNREACHABLE,
    503: NO_BUCKET,
  },
});

const readFile = operation({
  id: "readFile",
  summary: "Download one of your files",
  parameters: [idParam],
  gives: {
    status: 200,
    what: "Its bytes, which never change: an image or a PDF to show, anything else as an attachment",
  },
  refuses: { 404: "No file of yours has this id (fileNotFound)", 502: UNREACHABLE },
});

const deleteFile = operation({
  id: "deleteFile",
  summary: "Delete a file for good, without waiting for it to go by itself",
  description:
    "Its bytes leave the bucket, so no backup brings it back. An older version or a trashed note that mentions it is left without it.",
  parameters: [idParam],
  gives: { status: 204, what: "Deleted" },
  refuses: {
    404: "No file of yours has this id (fileNotFound)",
    409: "A note outside the trash mentions it (fileInUse)",
    503: NO_BUCKET,
  },
});

const readSharedFile = operation({
  id: "readSharedFile",
  summary: "A file a shared note shows, for anyone holding its link: no token needed",
  description:
    "One of the note's `files`. Answered with `Cache-Control: no-store`, so it stops with the link, or once the note no longer mentions it.",
  open: true,
  parameters: [idParam, linkHeader],
  gives: {
    status: 200,
    what: "Its bytes: an image or a PDF to show, anything else as an attachment",
  },
  refuses: {
    404: "The link was revoked, its note deleted, or it never was one (shareNotFound); or not a file the note shows (fileNotFound)",
    502: UNREACHABLE,
    503: NO_BUCKET,
  },
});

const collection = described({ get: listFiles, post: uploadFile });
const part = described({ put: sendPart });
const complete = described({ post: completeUpload });

const answeringBytes = (op: typeof readFile) => {
  const { get } = described({ get: op });
  return {
    get: {
      ...get!,
      responses: {
        ...get!.responses,
        200: { description: op.gives.what, content: { "application/octet-stream": binary } },
      },
    },
  };
};

export const filePaths = {
  "/api/files": {
    ...collection,
    post: {
      ...collection["post"]!,
      responses: {
        200: {
          description: "Uploaded before with this id and these bytes",
          ...json(jsonSchema(StoredFile)),
        },
        ...collection["post"]!.responses,
      },
      requestBody: { required: true, content: { "application/octet-stream": binary } },
    },
  },
  "/api/files/uploads": described({ post: startUpload }),
  "/api/files/uploads/{id}": described({ get: readUpload, delete: cancelUpload }),
  "/api/files/uploads/{id}/parts/{part}": {
    put: {
      ...part["put"]!,
      requestBody: { required: true, content: { "application/octet-stream": binary } },
    },
  },
  "/api/files/uploads/{id}/complete": {
    post: {
      ...complete["post"]!,
      responses: {
        200: { description: "Completed before", ...json(jsonSchema(StoredFile)) },
        ...complete["post"]!.responses,
      },
    },
  },
  "/api/files/{id}": { ...answeringBytes(readFile), ...described({ delete: deleteFile }) },
  "/api/shared/files/{id}": answeringBytes(readSharedFile),
};
