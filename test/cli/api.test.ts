// `pad api`: what it sends for what was typed, what it prints, and that the sign-in goes nowhere else.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { finished } from "@test/cli/support";
import { apiOn, memoryBucket, ROOT, spawnEnv, type TestServer, testServer } from "@test/support";
import * as Effect from "effect/Effect";

import { bodyOf, fieldsFrom, pathOn } from "@/cli/api-request";
import type { Note } from "@/shared/domain/domain";

const TOKEN = "whole-account-token";
const ESC = "\u001b";
const dir = mkdtempSync(join(tmpdir(), "pad-api-"));
let server: TestServer;

beforeAll(async () => {
  server = await testServer({ token: TOKEN, bucket: memoryBucket().bucket });
});
afterAll(async () => {
  await server.stop();
  rmSync(dir, { recursive: true, force: true });
});

const api = <T>(method: string, path: string, body?: unknown) =>
  apiOn(server.url, "human", TOKEN)<T>(method, path, body);
const env = (more: Record<string, string> = {}) =>
  spawnEnv({
    PAD_URL: server.url.origin,
    PAD_TOKEN: TOKEN,
    HOME: dir,
    XDG_CONFIG_HOME: dir,
    ...more,
  });
const command = (args: string[]) => [process.execPath, join(ROOT, "src/cli.ts"), "api", ...args];
/** What `pad api` did: its stdout as bytes, its stderr as text. */
const run = async (args: string[], more: Record<string, string> = {}, stdin = "") => {
  const proc = Bun.spawn(command(args), {
    cwd: dir,
    env: env(more),
    stdin: new Blob([stdin]),
    stdout: "pipe",
    stderr: "pipe",
  });
  const [bytes, err] = await Promise.all([
    new Response(proc.stdout).bytes(),
    new Response(proc.stderr).text(),
  ]);
  return { code: await proc.exited, bytes, out: new TextDecoder().decode(bytes), err };
};
const file = (name: string, text: string | Uint8Array) => {
  writeFileSync(join(dir, name), text);
  return name;
};

type Seen = { method: string; path: string; headers: Record<string, string>; body: string };
/** A server that keeps what it was asked, and answers `{}` unless told otherwise. */
const listener = (answer: (seen: Seen) => Response = () => Response.json({})) => {
  const seen: Seen[] = [];
  const listening = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: async (request) => {
      const { pathname, search } = new URL(request.url);
      const one = {
        method: request.method,
        path: pathname + search,
        headers: Object.fromEntries(request.headers),
        body: await request.text(),
      };
      seen.push(one);
      return answer(one);
    },
  });
  return {
    url: listening.url.origin,
    seen,
    [Symbol.dispose]: () => void listening.stop(true),
  };
};

describe("the answer", () => {
  test("is printed byte for byte: JSON, text, a file, and nothing for none", async () => {
    const note = await api<Note>("POST", "/api/notes", { body: `Plan ${ESC}[31m é` });
    const bytes = new TextEncoder().encode("a,b\r\n1,\u00e9\r\n");
    const upload = await run([
      "/api/files?name=table.csv",
      "--input",
      file("table.csv", bytes),
      "-H",
      "Content-Type: text/csv",
    ]);
    expect(upload).toMatchObject({ code: 0, err: "" });
    const { id } = JSON.parse(upload.out) as { id: string };
    const paths = [`/api/notes/${note.id}`, "/llms.txt", `/api/files/${id}`] as const;
    const answers = await Promise.all(
      paths.map(async (path) => {
        const [sent, printed] = await Promise.all([
          fetch(new URL(path, server.url), { headers: { authorization: `Bearer ${TOKEN}` } }),
          run([path]),
        ]);
        return { path, expected: await sent.bytes(), printed };
      }),
    );
    for (const { expected, printed } of answers) {
      expect(printed).toMatchObject({ code: 0, err: "" });
      expect(printed.bytes).toEqual(expected);
    }
    expect(answers[2]!.printed.bytes).toEqual(bytes);
    const deleted = await run([`/api/notes/${note.id}`, "-X", "delete"]);
    expect(deleted).toMatchObject({ code: 0, out: "", err: "" });
  });

  test("has its status and headers before it with --include", async () => {
    const { code, out } = await run(["/api/tags", "-i"]);
    expect(code).toBe(0);
    const [head, body] = out.split("\r\n\r\n");
    expect(head).toStartWith("HTTP/1.1 200\r\n");
    expect(head).toContain("\r\ncontent-type: application/json");
    expect(JSON.parse(body!)).toEqual(expect.any(Array));
    const both = await run(["/api/tags", "-i", "--json"]);
    expect(both).toMatchObject({ code: 1, out: "" });
    expect(both.err).toContain("leave out --json");
  });

  test("can't act on a terminal", async () => {
    const note = await api<Note>("POST", "/api/notes", { body: "Trip \u009b31m" });
    using text = listener(() => new Response(`a ${ESC}]0;owned`));
    const onTerminal = async (path: string, more = {}) => {
      const pieces: Uint8Array[] = [];
      const ended = Promise.withResolvers<void>();
      const proc = Bun.spawn(command([path]), {
        env: env(more),
        terminal: {
          cols: 200,
          rows: 50,
          data: (_terminal, piece) => void pieces.push(piece.slice()),
          exit: () => ended.resolve(),
        },
      });
      await Promise.all([proc.exited, ended.promise]);
      return new TextDecoder().decode(Buffer.concat(pieces));
    };
    const [json, plain] = await Promise.all([
      onTerminal(`/api/notes/${note.id}`),
      onTerminal("/text", { PAD_URL: text.url }),
    ]);
    expect((JSON.parse(json) as Note).body).toBe("Trip \u009b31m");
    expect(json).not.toContain("\u009b");
    expect(plain).toBe("a ^[]0;owned\r\n");
  });

  test("that stops half way exits 1", async () => {
    const cut = Bun.listen({
      hostname: "127.0.0.1",
      port: 0,
      socket: {
        data: (socket) => {
          socket.write("HTTP/1.1 200 OK\r\ncontent-length: 100\r\n\r\nhalf");
          socket.end();
        },
      },
    });
    const { code, err } = await run(["/x"], { PAD_URL: `http://127.0.0.1:${cut.port}` });
    cut.stop(true);
    expect(code).toBe(1);
    expect(err).toStartWith("pad: ");
    expect(err).not.toContain("    at ");
  });
});

describe("the request", () => {
  const sentBy = async (args: string[], stdin = "") => {
    using to = listener();
    const { code, err } = await run(args, { PAD_URL: to.url }, stdin);
    expect([err, code]).toEqual(["", 0]);
    expect(to.seen).toHaveLength(1);
    return to.seen[0]!;
  };

  test("is a GET, and with fields a POST of their JSON", async () => {
    const text = file("body.md", "# Trip\n");
    const [got, sent] = await Promise.all([
      sentBy(["api/notes?limit=1"]),
      sentBy(
        ["/x", "-f", "title=1=1", "-f", "n=5", "-f", "tags[]=a", "-f", "tags[]=b"].concat(
          ["-f", "view[sort][by]=title", "-F", "limit=5", "-F", "on=true", "-F", "none=null"],
          ["-F", `body=@${text}`, "-F", "more=@-", "-F", "empty[]"],
        ),
        "piped",
      ),
    ]);
    expect(got).toMatchObject({ method: "GET", path: "/api/notes?limit=1", body: "" });
    expect(sent.method).toBe("POST");
    expect(sent.headers["content-type"]).toBe("application/json");
    expect(JSON.parse(sent.body)).toEqual({
      title: "1=1",
      n: "5",
      tags: ["a", "b"],
      view: { sort: { by: "title" } },
      limit: 5,
      on: true,
      none: null,
      body: "# Trip\n",
      more: "piped",
      empty: [],
    });
  });

  test("has its fields in the query with GET, and beside a body", async () => {
    const put = ["/x", "-X", "PUT", "-f", "name=a b", "--input", "-", "-H", "content-type: a/b"];
    const [read, sent, json] = await Promise.all([
      sentBy(
        ["/x?a=1", "--method", "GET", "-f", "q=#a&b", "-f", "tag[]=x"].concat("-F", "tag[]=y"),
      ),
      sentBy(put, "as it is\n"),
      sentBy(["/x", "--input", file("n.json", "[1]")]),
    ]);
    expect(read).toMatchObject({ method: "GET", body: "" });
    expect(read.path).toBe("/x?a=1&q=%23a%26b&tag=x&tag=y");
    expect(sent).toMatchObject({ method: "PUT", path: "/x?name=a+b", body: "as it is\n" });
    expect(sent.headers["content-type"]).toBe("a/b");
    expect(json).toMatchObject({ method: "POST", body: "[1]" });
    expect(json.headers["content-type"]).toBe("application/json");
  });

  test("carries the headers it was given", async () => {
    const [sent, link] = await Promise.all([
      sentBy(["/x", "-H", 'If-Match: "a:b"', "-H", "Accept: text/plain"]),
      sentBy(["/x", "-H", "X-Pad-Link: abc"]),
    ]);
    expect(sent.headers).toMatchObject({ "if-match": '"a:b"', accept: "text/plain" });
    // Its name is like those `pad` sets, but it opens a shared link.
    expect(link.headers["x-pad-link"]).toBe("abc");
  });

  test("has the text of a file as PowerShell writes it, in UTF-16", async () => {
    const utf16 = file("utf16.md", Buffer.from("\ufeffhi\u00e9", "utf16le"));
    const { body } = await sentBy(["/x", "-F", `body=@${utf16}`]);
    expect(JSON.parse(body)).toEqual({ body: "hi\u00e9" });
  });

  test("that can't be made is refused before anything is sent", async () => {
    using to = listener();
    const refused: [string[], string][] = [
      [["/x", "-X", "FETCH"], "GET, HEAD, POST"],
      [["/x", "-X", "GET", "--input", "-"], "no body"],
      [["/x", "-F", "a=@-", "--input", "-"], "Only one thing"],
      [["/x", "--input", "missing.json"], "Can't read missing.json"],
      [["/x", "-F", "a=@missing.md"], "Can't read missing.md"],
      [["/x", "-f", "word"], "name=value"],
      [["/x", "-H", "word"], "Name: value"],
      [["/x", "-H", "x-a: \u0142"], "x-a"],
      [["/x?q=#tag"], "%23"],
    ];
    await Promise.all(
      refused.map(async ([args, told]) => {
        const { code, out, err } = await run(args, { PAD_URL: to.url });
        expect([args, code, out]).toEqual([args, 1, ""]);
        expect(err).toContain(told);
      }),
    );
    expect(to.seen).toEqual([]);
  });
});

describe("the fields", () => {
  const json = (raw: string[], magic: string[] = []) =>
    Effect.runPromise(
      Effect.flatMap(
        fieldsFrom(raw, magic, () => Effect.succeed("read")),
        bodyOf,
      ),
    );

  test("that would lose one another are refused", async () => {
    for (const fields of [
      ["a=1", "a=2"],
      ["a=1", "a[b]=2"],
      ["a[b]=1", "a=2"],
      ["a[]=1", "a[b]=2"],
      ["a[b]=1", "a[]=2"],
      ["a[][b]=1"],
      ["a[=1"],
      ["[a]=1"],
    ])
      expect([fields, await json(fields).catch((e: Error) => e.name)]).toEqual([
        fields,
        "ApiError",
      ]);
  });

  test("are text where a number would change", async () => {
    const values = ["007", "1.5", "12345678901234567890", "-3", "0", "-0", "", "True"];
    const sent = await json(
      [],
      values.map((value) => `list[]=${value}`),
    );
    expect(sent).toBe('{"list":["007","1.5","12345678901234567890",-3,0,"-0","","True"]}');
  });

  test("may have any name", async () => {
    expect(await json(["__proto__[a]=1", "constructor=2"])).toBe(
      '{"__proto__":{"a":"1"},"constructor":"2"}',
    );
    expect(({} as Record<string, unknown>)["a"]).toBeUndefined();
  });
});

describe("a refusal", () => {
  test("is on stderr alone, with the API's words, and exits 1", async () => {
    const missing = "/api/notes/not-a-note-id";
    const [words, json, head] = await Promise.all([
      run([missing]),
      run([missing, "--json"]),
      run([missing, "-i"]),
    ]);
    for (const { code, out } of [words, json, head]) expect([code, out]).toEqual([1, ""]);
    expect(words.err).toStartWith("pad: ");
    expect(JSON.parse(json.err)).toMatchObject({
      code: "noteNotFound",
      error: expect.any(String),
      request_id: expect.any(String),
    });
    expect(head.err).toStartWith("HTTP/1.1 404");
    expect(head.err).toContain("\npad: ");
  });
});

describe("the sign-in goes to its server alone", () => {
  test("an address of another place is refused, and nothing is sent", async () => {
    using there = listener();
    using here = listener();
    const host = there.url.replace("http:", "");
    const refused = [there.url, `${there.url}/api/notes`, host, host.replaceAll("/", "\\")];
    // What would end the server's name, or go on from it, is a part of the path.
    const allowed = [`@${host.slice(2)}/x`, ".example.com/x"];
    const [refusedAnswers, allowedAnswers] = await Promise.all([
      Promise.all(
        refused.map(async (path) => ({ path, ...(await run([path], { PAD_URL: here.url })) })),
      ),
      Promise.all(
        allowed.map(async (path) => ({ path, ...(await run([path], { PAD_URL: here.url })) })),
      ),
    ]);
    for (const { path, code, out, err } of refusedAnswers) {
      expect([path, code, out]).toEqual([path, 1, ""]);
      expect(err).toContain("only a path");
    }
    for (const { code } of allowedAnswers) expect(code).toBe(0);
    expect(here.seen.map(({ path }) => path).toSorted()).toEqual(
      [`/@${host.slice(2)}/x`, "/.example.com/x"].toSorted(),
    );
    expect(there.seen).toEqual([]);
  });

  test("nor does a path leave the one the scratchpad is under", async () => {
    const on = (url: string, path: string) => Effect.runPromise(pathOn(url, path));
    const under = "https://example.com/notes";
    expect(await on(under, "/api/notes")).toBe("/api/notes");
    for (const path of [
      "/../mail",
      "/%2e%2e/mail",
      "/api/..\\../../mail",
      "/..",
      "/../notes-2/x",
    ].concat(
      // As a proxy may read them: it decodes a slash, or makes one of two, before it looks for `..`.
      [
        "/..%2fmail",
        "/api/..%2F..%5cmail",
        "/%2e%2e%2fmail",
        "/api//../../mail",
        "/a/\t/../../mail",
      ],
    ))
      await expect(on(under, path)).rejects.toThrow("leads out of");
    for (const path of ["/api/notes/a%2Fb", "/api/files/a..b", "/api/notes?q=a//../../b"])
      expect(await on(under, path)).toBe(path);
    await expect(on(under, "C:/Program Files/Git/api/notes")).rejects.toThrow("api/notes");
  });

  test("a redirect isn't followed, to another place or to its own", async () => {
    using there = listener();
    using here = listener(({ path }) => {
      const [, to, status] = path.split("/");
      return new Response("moved", {
        status: Number(status),
        headers: { location: to === "away" ? `${there.url}/x` : "/again" },
      });
    });
    // One that has a browser repeat the request as it is, and one that makes a GET of it.
    const paths = ["/away/307", "/away/302", "/near/307", "/near/302"];
    await Promise.all(
      paths.map(async (path) => {
        const { code, out, err } = await run([path, "-f", "a=1"], { PAD_URL: here.url });
        expect([path, code, out]).toEqual([path, 1, ""]);
        expect(err).toContain(`${path.slice(-3)}, a redirect to `);
      }),
    );
    expect(here.seen.map(({ path }) => path).toSorted()).toEqual(paths.toSorted());
    expect(there.seen).toEqual([]);
  });

  test("a header can't replace it, who writes, or the site it reaches", async () => {
    using to = listener();
    const names = [
      "Authorization",
      "authorization ",
      "Proxy-Authorization",
      "Cookie",
      "Host",
      "X-Pad-Author",
      "x-pad-client",
      "x-pad-caller",
      "x-pad-model",
      "x-pad-operation",
      "Content-Length",
      "Transfer-Encoding",
    ];
    await Promise.all(
      names.map(async (name) => {
        const { code, out, err } = await run(["/x", "-H", `${name}: s3cret`], { PAD_URL: to.url });
        expect([name, code, out]).toEqual([name, 1, ""]);
        expect(err).toContain(name.trim().toLowerCase());
        expect(err).not.toContain("s3cret");
      }),
    );
    expect(to.seen).toEqual([]);
  });
});

describe("whose sign-in", () => {
  /** An agent's own sign-in file, as `pad agent add` leaves it. */
  const agent = (name: string, held: object) => {
    mkdirSync(join(dir, "scratchpad", "agents"), { recursive: true });
    const path = join(dir, "scratchpad", "agents", `${name}.json`);
    writeFileSync(path, JSON.stringify({ author: name, caller: name, ...held }));
    return path;
  };
  // The person's own is in the shell all the same, and must not be used.
  const asAgent = { PAD_URL: "" };

  test("an agent's does what it may, under its name, and is told what it may not", async () => {
    const { token } = await api<{ token: string }>("POST", "/api/tokens", {
      name: "robin",
      scopes: ["notes:read:self", "notes:write:self"],
      author: "token",
      client: "pad",
    });
    agent("robin", { url: server.url.origin, token });
    const as = ["--agent", "robin", "--model", "model-1"];
    const made = await run([...as, "/api/notes", "-f", "body=By an agent"], asAgent);
    expect(made).toMatchObject({ code: 0, err: "" });
    const { id } = JSON.parse(made.out) as Note;
    const entry = await api<Note>("GET", `/api/notes/${id}`);
    expect(entry).toMatchObject({ author: "robin", client: "pad", model: "model-1" });

    const refused = await run([...as, `/api/notes/${id}`, "-X", "DELETE", "--json"], asAgent);
    expect(refused).toMatchObject({ code: 1, out: "" });
    expect(JSON.parse(refused.err)).toMatchObject({ code: "forbidden" });
    expect(refused.err).toContain("notes:delete:self");
    expect(await api<Note>("GET", `/api/notes/${id}`)).toMatchObject({ id });
  });

  test("one that ended is renewed, and the request sent again whole", async () => {
    using to: ReturnType<typeof listener> = listener(({ path, headers }) => {
      if (path === "/.well-known/oauth-authorization-server")
        return Response.json(
          Object.fromEntries(
            ["authorization", "token", "registration", "revocation"].map((name) => [
              `${name}_endpoint`,
              `${to.url}/oauth/${name}`,
            ]),
          ),
        );
      if (path === "/oauth/token")
        return Response.json({ access_token: "new", refresh_token: "next", expires_in: 3600 });
      return headers["authorization"] === "Bearer new"
        ? Response.json({ ok: true })
        : Response.json({ error: "unauthorized" }, { status: 401 });
    });
    const held = { client_id: "c", access_token: "old", refresh_token: "first", expires_at: 0 };
    const path = agent("wren", { url: to.url, oauth: held });
    const { code, out, err } = await run(["--agent", "wren", "/x", "-f", "a=1"], asAgent);
    expect([err, code, out]).toEqual(["", 0, '{"ok":true}']);
    expect(to.seen.filter((one) => one.path === "/x").map(({ body }) => body)).toEqual([
      '{"a":"1"}',
      '{"a":"1"}',
    ]);
    expect(JSON.parse(readFileSync(path, "utf8")).oauth.access_token).toBe("new");
  });

  test("the server's log names the command, and nothing that was typed", async () => {
    const before = server.logs.length;
    await Promise.all([
      run(["/api/notes?q=zebra", "-X", "GET", "-f", "tag=zebra"]),
      run(["/api/notes", "-f", "body=zebra"]),
    ]);
    const logged = server.logs.slice(before);
    const requests = logged.map(({ annotations }) => annotations).filter((a) => a["operation"]);
    expect(requests).toHaveLength(2);
    for (const one of requests) expect(one).toMatchObject({ client: "pad", operation: "api" });
    expect(JSON.stringify(logged)).not.toContain("zebra");
  });
});

test("its help shows a read, a write and where every endpoint is", async () => {
  const help = await finished(
    Bun.spawn(command(["--help"]), { env: env(), stdout: "pipe", stderr: "pipe" }),
  );
  for (const shown of ["pad api /openapi.json", "-X GET", '-f "body='])
    expect(help.out).toContain(shown);
});
