import { NOTE_ID } from "@/shared/domain/ids";

// What the service worker kept of the API to answer offline (public/sw.js). The app itself stays:
// only what was read from the server goes.
export async function forgetCached() {
  if (!("caches" in globalThis)) return;
  for (const name of await caches.keys()) {
    const cache = await caches.open(name);
    for (const request of await cache.keys())
      if (new URL(request.url).pathname.startsWith("/api/")) await cache.delete(request);
  }
}

/** The same for one address, such as an image's that was deleted for good. */
export async function forgetPath(path: string) {
  if (!("caches" in globalThis)) return;
  for (const name of await caches.keys()) await (await caches.open(name)).delete(path);
}

/**
 * What the service worker last kept for `path` (`GET /api/…`), if anything. Read before the first
 * network answer arrives so reopening a screen on the same device paints at once (marked
 * provisional) instead of waiting on placeholders.
 */
export async function readCached<T>(path: string): Promise<T | undefined> {
  if (!("caches" in globalThis)) return undefined;
  try {
    const res = await caches.match(path);
    if (!res?.ok) return undefined;
    return (await res.json()) as T;
  } catch {
    return undefined;
  }
}

/** The ids of the notes the service worker kept whole, which open without a server. */
export async function keptNoteIds(): Promise<ReadonlySet<string>> {
  const ids = new Set<string>();
  if (!("caches" in globalThis)) return ids;
  try {
    for (const name of await caches.keys())
      for (const { url } of await (await caches.open(name)).keys()) {
        const id = /^\/api\/notes\/([^/]+)$/.exec(new URL(url).pathname)?.[1];
        // Not `count` or `named`, which are answers about notes.
        if (id && NOTE_ID.test(id)) ids.add(id);
      }
  } catch {
    // A browser that keeps nothing (a private window) has none.
  }
  return ids;
}
