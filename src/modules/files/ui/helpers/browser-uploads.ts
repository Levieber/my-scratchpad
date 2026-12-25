// The app's one queue of uploads, on this browser's storage and connection.
import { api, explain, Offline, TimedOut, Unauthorized } from "@/app/ui/helpers/api";
import { keys, queryClient } from "@/app/ui/helpers/queries";
import { pageAccount } from "@/modules/access/ui/helpers/session-gate";
import { fileTypeOf } from "@/modules/files/domain/files";
import type { FileList } from "@/modules/files/domain/schemas";
import { isPassing } from "@/modules/files/domain/send";
import { failureOf } from "@/modules/files/ui/helpers/api-files";
import { keptFiles } from "@/modules/files/ui/helpers/kept-files";
import { Uploads } from "@/modules/files/ui/helpers/uploads";

const account = () => pageAccount() ?? "";

// Only a page served over https, or from this machine, has them. Without, two tabs may send the
// same file, which the server takes as one.
const locks = (navigator as Partial<Navigator>).locks;

export const uploads = new Uploads({
  kept: keptFiles(account),
  send: ({ id, name, data }, onShare) => api.uploadFile(id, name, data, onShare),
  failure: (e) =>
    e instanceof Offline ||
    e instanceof TimedOut ||
    e instanceof Unauthorized ||
    isPassing(failureOf(e))
      ? { later: true }
      : { later: false, reason: explain(e) },
  onSent: (file) => {
    // What uses it is for the answer that follows to say.
    const added = { ...file, used_in: [], remove_at: null };
    queryClient.setQueryData<FileList>(
      keys.files,
      (was) => was && { ...was, files: [...was.files.filter((f) => f.id !== file.id), added] },
    );
    void queryClient.invalidateQueries({ queryKey: keys.files });
  },
  shows: (url) =>
    new Promise((resolve) => {
      const image = new Image();
      image.addEventListener("load", () => resolve(true));
      image.addEventListener("error", () => resolve(false));
      image.src = url;
    }),
  alone: async (work) => (locks ? locks.request("pad-files", work) : work()),
});

/** Adds `files` under ids made by the caller, and sends them. */
export async function sendFiles(files: readonly { id: string; file: File }[]) {
  const at = Date.now();
  await Promise.all(
    files.map(({ id, file }, i) =>
      uploads.add({
        id,
        name: file.name,
        type: fileTypeOf(file.name) ?? file.type,
        data: file,
        account: account(),
        at: at + i / files.length,
      }),
    ),
  );
  await uploads.run();
}

/** Sends what closed tabs left, and what waited for the connection. */
export const sendLeftFiles = () => uploads.load().then(() => uploads.run());
