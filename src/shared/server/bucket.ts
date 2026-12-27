// The S3 buckets the server keeps bytes in, one or two: backups under `backups/`, the files of
// notes under `files/`. Each subject owns its prefix and never lists or removes outside it.
import * as Data from "effect/Data";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";

/** The few things the server needs of a bucket, so tests can give it one in memory. */
export interface Bucket {
  /** Every object under `prefix`, however many pages the listing takes. */
  list: (prefix: string) => Promise<{ key: string; size: number }[]>;
  write: (key: string, data: Uint8Array, type: string) => Promise<void>;
  /** The object's bytes, or undefined when there is none. */
  read: (key: string) => Promise<Uint8Array | undefined>;
  remove: (key: string) => Promise<void>;
}

/** Where each kind of bytes goes, often the same one; a kind without a bucket is off. */
export type Buckets = { backups?: Bucket | undefined; files?: Bucket | undefined };

/** The bucket didn't answer, or answered with an error. */
export class BucketError extends Data.TaggedError("BucketError")<{ cause: unknown }> {}

/** A call to the bucket, its failure typed. */
export const callBucket = <A>(f: () => Promise<A>) =>
  Effect.tryPromise({ try: f, catch: (cause) => new BucketError({ cause }) });

/** The settings of an S3 bucket (Railway's, or any other S3 server's). */
export type BucketConfig = {
  bucket: string;
  endpoint: string;
  accessKeyId: string;
  secretAccessKey: Redacted.Redacted;
  region: string;
  /** `virtual` puts the bucket in the host name (Railway's buckets), `path` in the path (most self-hosted servers). */
  urlStyle: "virtual" | "path";
};

/** A bucket on an S3 server, through Bun's own client. */
export const s3Bucket = (config: BucketConfig): Bucket => {
  const virtual = config.urlStyle === "virtual";
  const endpoint = new URL(config.endpoint);
  // Bun's client wants the bucket's own host when it is in the host name.
  if (virtual) endpoint.hostname = `${config.bucket}.${endpoint.hostname}`;
  const client = new Bun.S3Client({
    bucket: config.bucket,
    endpoint: endpoint.origin,
    accessKeyId: config.accessKeyId,
    secretAccessKey: Redacted.value(config.secretAccessKey),
    region: config.region,
    virtualHostedStyle: virtual,
  });
  return {
    list: async (prefix) => {
      const objects: { key: string; size: number }[] = [];
      for (let startAfter: string | undefined; ;) {
        const page = await client.list({ prefix, ...(startAfter && { startAfter }) });
        for (const o of page.contents ?? []) objects.push({ key: o.key, size: o.size ?? 0 });
        if (!page.isTruncated || !page.contents?.length) return objects;
        startAfter = page.contents.at(-1)?.key;
      }
    },
    write: async (key, data, type) => {
      await client.write(key, data, { type });
    },
    read: async (key) => {
      const file = client.file(key);
      return (await file.exists()) ? new Uint8Array(await file.arrayBuffer()) : undefined;
    },
    remove: (key) => client.delete(key),
  };
};
