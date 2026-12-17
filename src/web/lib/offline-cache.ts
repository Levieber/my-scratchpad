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
