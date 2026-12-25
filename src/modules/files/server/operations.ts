// The operations on files: what each takes, answers and refuses.
import { jsonSchema } from "@/modules/docs/server/api/from-domain";
import { described, operation } from "@/modules/docs/server/api/operation";
import { idParam, json } from "@/modules/docs/server/api/parts";
import { FILE_ENDINGS, UNUSED_DAYS } from "@/modules/files/domain/files";
import { FileList, StoredFile } from "@/modules/files/domain/schemas";
import { NOTE_ID } from "@/shared/domain/ids";

const UNREACHABLE = "The bucket didn't answer (filesUnavailable)";
const binary = { schema: { type: "string", format: "binary" } };

export const listFiles = operation({
  id: "listFiles",
  summary: "Your files, newest first, how much space they use and what may be uploaded",
  description: `A file no note, saved version or trashed note has mentioned for ${UNUSED_DAYS} days is removed.`,
  gives: { status: 200, what: "The files and the limits", as: FileList },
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
    503: "The server has no bucket to keep files in (filesDisabled)",
  },
});

const readFile = operation({
  id: "readFile",
  summary: "Download one of your files",
  parameters: [idParam],
  gives: {
    status: 200,
    what: "Its bytes, which never change: an image to show, anything else as an attachment",
  },
  refuses: { 404: "No file of yours has this id (fileNotFound)", 502: UNREACHABLE },
});

const collection = described({ get: listFiles, post: uploadFile });
const one = described({ get: readFile });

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
  "/api/files/{id}": {
    get: {
      ...one["get"]!,
      responses: {
        ...one["get"]!.responses,
        200: { description: readFile.gives.what, content: { "application/octet-stream": binary } },
      },
    },
  },
};
