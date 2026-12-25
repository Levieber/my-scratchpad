// The files on their way to the server. A note mentions a file from the moment it is added, under
// an id made here, so writing goes on while it is sent; until the server has it, it is kept on
// this device (kept-files.ts), and a closed tab or a lost connection loses nothing.
import { isImageType } from "@/modules/files/domain/files";
import type { StoredFile } from "@/modules/files/domain/schemas";
import type { Kept, KeptFile } from "@/modules/files/ui/helpers/kept-files";
import { Store } from "@/shared/ui/helpers/store";

export type Upload = {
  id: string;
  name: string;
  type: string;
  /** Where the page shows an image from before the server has it. */
  preview?: string | undefined;
} & (
  | { state: "waiting" }
  /** `share` is how much has arrived, from 0 to 1. */
  | { state: "sending"; share: number }
  /** The server refused it, as `reason` says. */
  | { state: "failed"; reason: string }
);

/** How a failed send stands: to be sent later by itself, or refused, in the person's words. */
export type SendFailure = { later: true } | { later: false; reason: string };

export type UploadsNeed = {
  kept: Kept;
  send: (file: KeptFile, onShare: (share: number) => void) => Promise<StoredFile>;
  failure: (error: unknown) => SendFailure;
  /** The server has it: what reads files learns of it before its upload goes. */
  onSent: (file: StoredFile) => void;
  /** Whether the browser can show the image at `url`: a damaged one is shown as any other file. */
  shows: (url: string) => Promise<boolean>;
  /** Runs one at a time among every tab of this browser. */
  alone: <T>(work: () => Promise<T>) => Promise<T>;
};

/** Sends files one at a time, in the order they were added. */
export class Uploads {
  readonly list = new Store<readonly Upload[]>([]);
  private data = new Map<string, KeptFile>();
  private running: Promise<void> | null = null;

  constructor(private need: UploadsNeed) {}

  /** Keeps `file`, then shows it; `run` sends it. */
  async add(file: KeptFile) {
    // Kept first: one that waits and isn't kept is taken for sent by another tab.
    await this.need.kept.put(file);
    this.show(file);
  }

  /** What closed tabs left unsent. */
  async load() {
    for (const file of await this.need.kept.all()) this.show(file);
  }

  retry(id: string) {
    this.change(id, { state: "waiting" });
    return this.run();
  }

  /** Gives up a file; one already half sent is the server's to clean up. */
  async remove(id: string) {
    this.forget(id);
    await this.need.kept.remove(id);
  }

  /** Sends all that waits. Asked for while it does, it takes what was added since along. */
  run() {
    this.running ??= this.sendAll().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async sendAll() {
    for (;;) {
      const next = this.list.get().find(({ state }) => state === "waiting");
      const file = next && this.data.get(next.id);
      if (!file || !(await this.need.alone(() => this.sendOne(file)))) return;
    }
  }

  /** False when nothing can be sent now. */
  private async sendOne(file: KeptFile) {
    const { id } = file;
    // Another tab may have sent it, or given it up, while this one waited its turn.
    if (!(await this.need.kept.has(id))) {
      this.forget(id);
      return true;
    }
    this.change(id, { state: "sending", share: 0 });
    try {
      const stored = await this.need.send(file, (share) =>
        this.change(id, { state: "sending", share }),
      );
      this.need.onSent(stored);
      await this.remove(id);
      return true;
    } catch (error) {
      const failure = this.need.failure(error);
      this.change(
        id,
        failure.later ? { state: "waiting" } : { state: "failed", reason: failure.reason },
      );
      return !failure.later;
    }
  }

  private show(file: KeptFile) {
    const { id, name, type, data } = file;
    // Kept, it may have been loaded before the tab that adds it gets here.
    if (this.data.has(id)) return;
    this.data.set(id, file);
    const preview = isImageType(type) ? URL.createObjectURL(data) : undefined;
    this.list.set([...this.list.get(), { id, name, type, preview, state: "waiting" }]);
    if (!preview) return;
    void this.need.shows(preview).then((shown) => {
      if (shown) return;
      this.list.set(
        this.list
          .get()
          .map((upload) => (upload.id === id ? { ...upload, preview: undefined } : upload)),
      );
      URL.revokeObjectURL(preview);
    });
  }

  private change(
    id: string,
    to:
      | { state: "waiting" }
      | { state: "sending"; share: number }
      | { state: "failed"; reason: string },
  ) {
    this.list.set(
      this.list
        .get()
        .map(({ name, type, preview, ...was }) =>
          was.id === id ? { id, name, type, preview, ...to } : { name, type, preview, ...was },
        ),
    );
  }

  private forget(id: string) {
    const preview = this.list.get().find((upload) => upload.id === id)?.preview;
    this.data.delete(id);
    this.list.set(this.list.get().filter((upload) => upload.id !== id));
    if (preview) URL.revokeObjectURL(preview);
  }
}
