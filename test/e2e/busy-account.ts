// What a year leaves on the pages beside the notes: shared links, the trash, files, and what an
// account's own pages list. Apart from busy-seed.ts, whose tests count its notes, and since these
// need a server with an account and a bucket. Imports nothing of bun:test, so a script can run it.
import { createHash } from "node:crypto";

import { type Api, TEST_OWNER } from "@test/support";

import type { CreatedInvite } from "@/modules/access/domain/schemas";
import { DEFAULT_OWNER_ID } from "@/modules/access/storage/users";
import { BACKUP_EVERY, backupName, BACKUPS_KEPT, PREFIX } from "@/modules/data/server/backups";
import type { Note } from "@/shared/domain/domain";
import { LINK_HEADER } from "@/shared/domain/pages";
import type { Bucket } from "@/shared/server/bucket";

/** How many of each unless said: past what any screen shows at once. */
export const EACH = 40;

/** Members, whose passwords take long to keep: no more than these, however many of the rest. */
const MEMBERS = 20;

/** Names as people give them: some short, and some that go on. */
const NAMES = [
  "Garden",
  "Quarterly review of the delivery process, with everyone's comments",
  "Trip",
  "Receipts from the kitchen renovation, sorted by month and by shop",
  "Ideas",
  "Internationalization-and-localization-checklist-for-the-new-release",
] as const;

const named = (i: number) => `${NAMES[i % NAMES.length]} ${i + 1}`;

/** Makes `count`, some at a time: thousands of requests at once would run into their time limit. */
async function times<T>(count: number, make: (i: number) => Promise<T>) {
  const made: T[] = [];
  for (let from = 0; from < count; from += 40)
    made.push(
      ...(await Promise.all(
        Array.from({ length: Math.min(40, count - from) }, (_, i) => make(from + i)),
      )),
    );
  return made;
}

const REDIRECT = "http://127.0.0.1:9/callback";
const VERIFIER = "a-verifier-as-long-as-the-standard-asks-for-0123456789";

/** What any account keeps beside its notes: links, deleted notes and files, `each` of them. */
export async function seedBusyRows(api: Api, each = EACH): Promise<void> {
  const note = (title: string, body = "") =>
    api<Note>("POST", "/api/notes", { title, body: `# ${title}\n\n${body}` });
  await times(each, async (i) => {
    const { id } = await note(`Shared: ${named(i)}`);
    await api("POST", `/api/notes/${id}/share`);
  });
  await times(each, async (i) => {
    const { id } = await note(`Deleted: ${named(i)}`);
    await api("DELETE", `/api/notes/${id}`);
  });
  await times(each, async (i) => {
    const file = `${named(i)}.txt`;
    const { url: address } = await api<{ url: string }>(
      "POST",
      `/api/files?name=${encodeURIComponent(file)}`,
      `What is in file ${i}`,
    );
    // Half are in a note, and half in none.
    if (i % 2) await note(`With a file: ${named(i)}`, `[${file}](${address})`);
  });
}

/** The server an owner's account is filled on: where it answers, and the bucket it was given. */
export type OwnServer = { url: URL; bucket: Bucket };

/** What only an owner keeps, on `server`, which `api` speaks to as the owner. */
export async function seedBusyAccount(
  api: Api,
  { url, bucket }: OwnServer,
  each = EACH,
): Promise<void> {
  const send = async (path: string, init: RequestInit) => {
    const res = await fetch(new URL(path, url), init);
    if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
    return res;
  };
  const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
    send(path, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    });

  await times(each, (i) =>
    api("POST", "/api/tokens", { name: `Token: ${named(i)}`, scopes: ["notes:read:self"] }),
  );
  await times(each, (i) =>
    api("POST", "/api/oauth/redirects", { redirect_uri: `https://app-${i}.example/callback` }),
  );

  const invites = await times(each, () =>
    api<CreatedInvite>("POST", "/api/invites", { role_id: "member" }),
  );
  await Promise.all(
    invites.slice(-Math.min(MEMBERS, Math.ceil(each / 2))).map(async ({ token }, i) => {
      const account = { username: `member-${i + 1}`, password: TEST_OWNER.password };
      const accepted = await post(
        "/api/invites/accept",
        { ...account, name: `Member: ${named(i)}` },
        // Each from an address of their own, as people are: the server counts tries by address.
        { [LINK_HEADER]: token, "x-forwarded-for": `192.0.2.${i + 1}` },
      );
      const { id } = (await accepted.json()) as { id: string };
      if (i % 4 === 0) await api("DELETE", `/api/users/${id}`);
    }),
  );

  // One after another: several sign-ins at once count as attempts to guess the password.
  let cookie = "";
  for (let i = 0; i < 12; i++) {
    const signedIn = await post("/api/session", TEST_OWNER, {
      "user-agent": `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${140 + i}.0.0.0 Safari/537.36`,
    });
    cookie = signedIn.headers.getSetCookie()[0]!.split(";")[0]!;
  }
  for (let i = 0; i < 12; i++) await connectApp(`App: ${named(i)}`);

  // Backups can't be asked for in the past, so they are put where the server keeps them: one each
  // time it takes one, for as long as it keeps any. The run after deletes what its rule doesn't keep,
  // which leaves the list a year does. They have a size, and nothing to restore.
  const bytes = new Uint8Array(400_000);
  for (let age = BACKUP_EVERY; age < BACKUPS_KEPT; age += BACKUP_EVERY) {
    const name = backupName(new Date(Date.now() - age).toISOString(), DEFAULT_OWNER_ID);
    const size = Math.round(bytes.length * (1 - age / BACKUPS_KEPT));
    await bucket.write(PREFIX + name, bytes.subarray(0, size), "application/gzip");
  }
  await api("POST", "/api/backups");

  /** An app the owner approved, by the steps a real one takes. */
  async function connectApp(name: string) {
    const registered = await post("/oauth/register", {
      client_name: name,
      redirect_uris: [REDIRECT],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    });
    const { client_id } = (await registered.json()) as { client_id: string };
    const approved = await post(
      "/api/oauth/authorization",
      {
        response_type: "code",
        client_id,
        redirect_uri: REDIRECT,
        code_challenge: createHash("sha256").update(VERIFIER).digest("base64url"),
        code_challenge_method: "S256",
        decision: "allow",
      },
      { cookie, origin: url.origin },
    );
    const { redirect_to } = (await approved.json()) as { redirect_to: string };
    await send("/oauth/token", {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id,
        code: new URL(redirect_to).searchParams.get("code")!,
        redirect_uri: REDIRECT,
        code_verifier: VERIFIER,
      }),
    });
  }
}
