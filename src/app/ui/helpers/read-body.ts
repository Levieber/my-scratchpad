import { deadline } from "@/app/ui/helpers/deadline";
import { Offline, TimedOut } from "@/shared/ui/helpers/api-error";

/** How long an answer may stop coming: one that is only slow has no limit. */
const STALL_MS = 30_000;

/** All of an answer's body. The browser itself would wait for good on a connection gone silent. */
export async function readBody(res: Response): Promise<Blob> {
  const reader = res.body?.getReader();
  const pieces: Uint8Array<ArrayBuffer>[] = [];
  for (;;) {
    const { signal, clear } = deadline(STALL_MS);
    const stalled = new Promise<never>((_, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason as TimedOut));
    });
    try {
      const next = reader && (await Promise.race([reader.read(), stalled]));
      if (!next || next.done)
        return new Blob(pieces, { type: res.headers.get("content-type") ?? "" });
      pieces.push(next.value);
    } catch (e) {
      void reader?.cancel().catch(() => {});
      throw e instanceof TimedOut ? e : new Offline();
    } finally {
      clear();
    }
  }
}
