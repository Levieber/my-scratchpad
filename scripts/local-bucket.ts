// An S3 bucket in memory, on loopback, for a real server process that must have one and must not
// reach anyone's: what a rehearsal keeps its files in (rehearse.ts), and what tests share.

/** The most that S3 lists in one answer. */
const PAGE = 1000;

/** Starts one, empty. `settings` are the server's; whoever doesn't have its key is refused. */
export function localBucket() {
  const objects = new Map<string, Uint8Array<ArrayBuffer>>();
  const key = crypto.randomUUID();
  // As much of S3 as the server asks for, with the bucket's name in the path or in the host.
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: async (req) => {
      if (!req.headers.get("authorization")?.includes(`Credential=${key}/`))
        return new Response(null, { status: 403 });
      const url = new URL(req.url);
      const inHost = url.hostname.startsWith("notes.");
      const name = decodeURIComponent(url.pathname).replace(inHost ? "/" : /^\/notes\/?/, "");
      if (req.method === "PUT") {
        objects.set(name, await req.bytes());
        return new Response();
      }
      if (req.method === "DELETE") {
        objects.delete(name);
        return new Response(null, { status: 204 });
      }
      if (!name) {
        const prefix = url.searchParams.get("prefix") ?? "";
        const after = url.searchParams.get("start-after") ?? "";
        const found = [...objects]
          .filter(([k]) => k.startsWith(prefix) && k > after)
          .toSorted(([a], [b]) => (a < b ? -1 : 1));
        const contents = found
          .slice(0, PAGE)
          .map(([k, v]) => `<Contents><Key>${k}</Key><Size>${v.byteLength}</Size></Contents>`);
        return new Response(
          `<?xml version="1.0"?><ListBucketResult><Name>notes</Name><IsTruncated>${found.length > PAGE}</IsTruncated>${contents.join("")}</ListBucketResult>`,
          { headers: { "content-type": "application/xml" } },
        );
      }
      const found = objects.get(name);
      return found ? new Response(found) : new Response(null, { status: 404 });
    },
  });
  return {
    objects,
    settings: {
      PAD_BACKUP_BUCKET: "notes",
      PAD_BACKUP_ENDPOINT: server.url.origin,
      PAD_BACKUP_ACCESS_KEY_ID: key,
      PAD_BACKUP_SECRET_ACCESS_KEY: "secret",
      PAD_BACKUP_URL_STYLE: "path",
    },
    stop: () => server.stop(true),
  };
}
