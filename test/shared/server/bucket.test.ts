// The bucket through the client that production uses, over HTTP: the other tests give the server a
// bucket in memory, which has no addresses, pages or keys to get wrong.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";

import { localBucket } from "@scripts/local-bucket";
import * as Redacted from "effect/Redacted";

import { type BucketConfig, s3Bucket } from "@/shared/server/bucket";

let server: ReturnType<typeof localBucket>;
beforeAll(() => {
  server = localBucket();
});
beforeEach(() => server.objects.clear());
afterAll(() => server.stop());

const bytes = new TextEncoder().encode("a photo");
const KEY = "files/owner/café #1.png";

describe.each(["path", "virtual"] as const)("a bucket named in the %s", (urlStyle) => {
  const connect = (config: Partial<BucketConfig> = {}) =>
    s3Bucket({
      bucket: server.settings.PAD_BACKUP_BUCKET,
      // By name, since an IP address has no room for the bucket's own.
      endpoint: server.settings.PAD_BACKUP_ENDPOINT.replace("127.0.0.1", "localhost"),
      accessKeyId: server.settings.PAD_BACKUP_ACCESS_KEY_ID,
      secretAccessKey: Redacted.make(server.settings.PAD_BACKUP_SECRET_ACCESS_KEY),
      region: "auto",
      urlStyle,
      ...config,
    });

  test("gives back what was written under the same name, until it is removed", async () => {
    const bucket = connect();
    await bucket.write(KEY, bytes, "image/png");
    expect([...server.objects.keys()]).toEqual([KEY]);
    expect(await bucket.read(KEY)).toEqual(bytes);
    await bucket.remove(KEY);
    expect(await bucket.read(KEY)).toBeUndefined();
  });

  test("lists every object under a prefix once, past the end of a page", async () => {
    const names = Array.from({ length: 2001 }, (_, i) => `files/${String(i).padStart(4, "0")}`);
    for (const name of names) server.objects.set(name, new Uint8Array(1));
    server.objects.set("backups/other", new Uint8Array(1));
    const listed = await connect().list("files/");
    expect(listed.map(({ key }) => key)).toEqual(names);
    expect(await connect().list("none/")).toEqual([]);
  });

  test("a refused key is an error, never a file that isn't there or an empty list", async () => {
    server.objects.set(KEY, bytes);
    const refused = connect({ accessKeyId: "revoked" });
    await expect(refused.read(KEY)).rejects.toThrow();
    await expect(refused.list("files/")).rejects.toThrow();
    await expect(refused.write(KEY, new Uint8Array(1), "image/png")).rejects.toThrow();
    await expect(refused.remove(KEY)).rejects.toThrow();
    expect(server.objects.get(KEY)).toEqual(bytes);
  });
});
