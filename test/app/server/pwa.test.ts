import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inflateSync } from "node:zlib";

import { ROOT, type TestServer, testServer } from "@test/support";
import * as Effect from "effect/Effect";

import { contentSecurityPolicy, pageRoutes } from "@/app/server/pages";
import { buildPwaTo, PREBUILT } from "@/app/server/pwa-build";
import { FILE_ENDINGS, FILE_TYPES, isImageType } from "@/modules/files/domain/files";
import { LINK_PAGES, notePath, PAGES } from "@/shared/domain/pages";

let server: TestServer;
beforeAll(async () => {
  server = await testServer();
});
afterAll(() => server.stop());

const get = (path: string) => fetch(new URL(path, server.url));

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** What a PNG says about itself, and its first pixel (the corner), read without a decoder. */
function inspectPng(bytes: Buffer) {
  expect(bytes.subarray(0, 8).equals(PNG)).toBe(true);
  const colorType = bytes[25];
  const idat: Buffer[] = [];
  for (let at = 8; at < bytes.length;) {
    const length = bytes.readUInt32BE(at);
    if (bytes.toString("latin1", at + 4, at + 8) === "IDAT")
      idat.push(bytes.subarray(at + 8, at + 8 + length));
    at += 12 + length;
  }
  // The first row has nothing above or to its left, so whatever its filter, byte 1.. are the
  // first pixel as it is.
  const row = inflateSync(Buffer.concat(idat));
  return {
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
    // 6 = RGBA; 2 = RGB (no alpha at all, which Chrome writes when every pixel is opaque).
    hasAlpha: colorType === 6,
    cornerAlpha: colorType === 6 ? row[4] : 255,
  };
}

const png = async (path: string) => {
  const res = await get(path);
  expect([path, res.status, res.headers.get("content-type")]).toEqual([path, 200, "image/png"]);
  return inspectPng(Buffer.from(await res.arrayBuffer()));
};

describe("sharing to the app from another", () => {
  test("the share menu offers it for every type of file a note can hold", async () => {
    const { share_target } = (await (await get("/manifest.webmanifest")).json()) as {
      share_target: { params: { files: { accept: string[] }[] } };
    };
    // Android reads the types, and a computer the endings too. Any image, since Android leaves the
    // app out of the menu for a type it doesn't name: a phone's HEIC photo is better refused with
    // the reason.
    const types = Object.values(FILE_TYPES).map((type) => (isImageType(type) ? "image/*" : type));
    expect(share_target.params.files[0]!.accept.toSorted()).toEqual(
      [...new Set(types), ...FILE_ENDINGS.map((e) => `.${e}`)].toSorted(),
    );
  });

  test("no browser keeps the manifest or the service worker, or an installed app would never learn of a change", async () => {
    for (const path of ["/manifest.webmanifest", "/sw.js"])
      expect([path, (await get(path)).headers.get("cache-control")]).toEqual([path, "no-store"]);
  });

  test("without a service worker to take it, the app opens and says it didn't arrive", async () => {
    const res = await fetch(new URL("/share-target", server.url), {
      method: "POST",
      body: new FormData(),
      redirect: "manual",
    });
    expect([res.status, res.headers.get("location")]).toEqual([303, "/?shared=lost"]);
  });
});

describe("PWA icons", () => {
  test("every icon the manifest names is served, at the size it declares", async () => {
    const manifest = (await (await get("/manifest.webmanifest")).json()) as {
      icons: { src: string; sizes: string; type: string; purpose: string }[];
    };
    const pngs = manifest.icons.filter((i) => i.type === "image/png");
    expect(pngs.map((i) => i.sizes).toSorted()).toEqual(["192x192", "512x512", "512x512"]);
    for (const { src, sizes } of pngs) {
      const { width, height } = await png(`/${src}`);
      expect(`${width}x${height}`).toBe(sizes);
    }
    expect((await get("/icon.svg")).headers.get("content-type")).toBe("image/svg+xml");
  });

  test("icons are cacheable for a day: they have no hash in their name to cache them for good", async () => {
    for (const path of [
      "/icon.svg",
      "/icon-192.png",
      "/icon-512.png",
      "/icon-maskable-512.png",
      "/apple-touch-icon.png",
      "/favicon.ico",
    ])
      expect([path, (await get(path)).headers.get("cache-control")]).toEqual([
        path,
        "public, max-age=86400",
      ]);
  });

  test("an icon is either `any` or `maskable`, never both: one image can't suit both", async () => {
    const manifest = (await (await get("/manifest.webmanifest")).json()) as {
      icons: { purpose: string }[];
    };
    expect(manifest.icons.map((i) => i.purpose).toSorted()).toEqual([
      "any",
      "any",
      "any",
      "maskable",
    ]);
  });

  test("the `any` icons keep their rounded corners; the maskable one fills its square", async () => {
    for (const path of ["/icon-192.png", "/icon-512.png"]) {
      const { hasAlpha, cornerAlpha } = await png(path);
      expect([path, hasAlpha, cornerAlpha]).toEqual([path, true, 0]);
    }
    expect((await png("/icon-maskable-512.png")).cornerAlpha).toBe(255);
  });

  test("the home-screen icon iOS uses is 180 px and opaque (iOS paints transparency black)", async () => {
    const icon = await png("/apple-touch-icon.png");
    expect([icon.width, icon.height, icon.cornerAlpha]).toEqual([180, 180, 255]);
  });

  test("the page links that icon, so iOS finds it when the page is added to the home screen", async () => {
    const page = await (await get("/")).text();
    const href = /<link[^>]*rel="apple-touch-icon"[^>]*href="([^"]+)"/.exec(page)?.[1];
    expect(href).toBeDefined();
    // Whatever address the bundler gave it, it has to answer with the icon.
    const { width, height } = await png(new URL(href!, new URL("/", server.url)).pathname);
    expect([width, height]).toEqual([180, 180]);
  });

  test("another site can show the app's icons, and nothing else of it", async () => {
    const policy = async (path: string) =>
      (await get(path)).headers.get("cross-origin-resource-policy");
    for (const path of ["/favicon.ico", "/icon.svg", "/icon-192.png", "/apple-touch-icon.png"])
      expect([path, await policy(path)]).toEqual([path, "cross-origin"]);
    for (const path of ["/", "/sw.js", "/manifest.webmanifest", "/api/health"])
      expect([path, await policy(path)]).toEqual([path, "same-origin"]);
  });

  test("the page links its tab icon, so what runs no JavaScript finds it too", async () => {
    const page = await (await get("/")).text();
    const href = /<link[^>]*rel="icon"[^>]*href="([^"]+)"/.exec(page)?.[1];
    expect(href).toBeDefined();
    const icon = await get(new URL(href!, new URL("/", server.url)).pathname);
    expect([icon.status, icon.headers.get("content-type")]).toEqual([200, "image/svg+xml"]);
    expect(await icon.text()).toBe(await (await get("/icon.svg")).text());
  });

  test("what asks for a site's icon without reading its page gets one at /favicon.ico", async () => {
    const icon = await get("/favicon.ico");
    expect([icon.status, icon.headers.get("content-type")]).toEqual([200, "image/x-icon"]);
    const bytes = Buffer.from(await icon.arrayBuffer());
    // An icon file with one image, which starts where the file says and is a PNG.
    expect([bytes.readUInt16LE(2), bytes.readUInt16LE(4)]).toEqual([1, 1]);
    const [length, start] = [bytes.readUInt32LE(14), bytes.readUInt32LE(18)];
    expect(start + length).toBe(bytes.length);
    expect(bytes.subarray(start + 1, start + 4).toString()).toBe("PNG");
  });
});

describe("PWA pages", () => {
  test("each page's address serves the app, so a reload or a bookmark opens it", async () => {
    const home = await (await get("/")).text();
    for (const path of ["/agents", "/shared", "/trash", "/settings"]) {
      const res = await get(path);
      expect([path, res.status, res.headers.get("content-type")]).toEqual([
        path,
        200,
        "text/html;charset=utf-8",
      ]);
      expect(await res.text()).toBe(home);
    }
  });

  test("a share or invite link's address serves the app too, telling no other site or search engine of it", async () => {
    const home = await (await get("/")).text();
    for (const page of LINK_PAGES) {
      const res = await get(page.replace(":token", "a".repeat(43)));
      const html = await res.text();
      expect([page, res.status]).toEqual([page, 200]);
      // The same document, but a shared note's never shows the app's logo while it loads.
      if (page.startsWith("/s")) {
        expect(html).not.toContain('id="boot"');
        expect(html).toContain('<div id="root"></div>');
      } else expect(html).toBe(home);
      expect(res.headers.get("content-security-policy")).toBe(contentSecurityPolicy(false));
      expect(res.headers.get("referrer-policy")).toBe("no-referrer");
      expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    }
    expect((await get(`/invite/${"a".repeat(43)}`)).status).toBe(404);
    expect((await get("/")).headers.get("referrer-policy")).toBe("no-referrer");
    expect((await get("/")).headers.get("x-robots-tag")).toBeNull();
  });

  test("dev workbench addresses serve the app only in development mode", async () => {
    for (const path of [
      "/_dev",
      "/_dev/components",
      "/_dev/prototypes",
      "/_dev/prototypes/starter",
    ]) {
      const res = await get(path);
      expect([path, res.status]).toEqual([path, 404]);
    }

    const devServer = await testServer({ development: true });
    try {
      const home = await (await fetch(new URL("/", devServer.url))).text();
      for (const path of [
        "/_dev",
        "/_dev/components",
        "/_dev/prototypes",
        "/_dev/prototypes/starter",
      ]) {
        const res = await fetch(new URL(path, devServer.url));
        expect([path, res.status, res.headers.get("content-type")]).toEqual([
          path,
          200,
          "text/html;charset=utf-8",
        ]);
        expect(await res.text()).toBe(home);
      }
    } finally {
      await devServer.stop();
    }

    const prev = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    try {
      expect(
        Object.keys(pageRoutes(true, undefined, { token: false })).filter((r) =>
          r.startsWith("/_dev"),
        ),
      ).toEqual([]);
    } finally {
      if (prev === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prev;
    }
  });
});

describe("PWA Content-Security-Policy", () => {
  const policy = async (path: string) => {
    const header = (await get(path)).headers.get("content-security-policy") ?? "";
    return Object.fromEntries(
      header.split(";").map((d) => {
        const [name = "", ...sources] = d.trim().split(/\s+/);
        return [name, sources];
      }),
    );
  };

  test("every page, and a note's address, is served under it: only this site's scripts, no plugins, no framing", async () => {
    for (const path of [...Object.values(PAGES), notePath("a_b-c123")]) {
      const csp = await policy(path);
      expect([path, csp["script-src"]]).toEqual([path, ["'self'"]]);
      expect(csp["object-src"]).toEqual(["'none'"]);
      expect(csp["frame-ancestors"]).toEqual(["'none'"]);
      expect(csp["connect-src"]).toEqual(["'self'"]);
    }
  });

  test("what it must allow: the service worker, the manifest, the icons", async () => {
    const csp = await policy("/");
    expect(csp["worker-src"]).toEqual(["'self'"]);
    expect(csp["manifest-src"]).toEqual(["'self'"]);
    expect(csp["img-src"]).toContain("'self'");
  });

  test("the page needs nothing it forbids: no inline script, every script from this site", async () => {
    const page = await (await get("/")).text();
    const scripts = [...page.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
    expect(scripts.length).toBeGreaterThan(0);
    for (const [, attrs = "", body = ""] of scripts) {
      expect(body.trim()).toBe("");
      expect(/src="(\/[^/"][^"]*)"/.test(attrs)).toBe(true);
    }
  });

  test("development allows the dev server's inline script and its WebSocket, production doesn't", () => {
    expect(contentSecurityPolicy(true)).toContain("script-src 'self' 'unsafe-inline'");
    expect(contentSecurityPolicy(true)).toContain("connect-src 'self' ws: wss:");
    expect(contentSecurityPolicy(false)).toContain("script-src 'self';");
  });
});

// The app built ahead of time (scripts/build.ts web) and served from files, so the server never
// loads Bun's bundler and Tailwind's compiler: that costs ~80 MB of RSS for as long as it runs.
describe("a prebuilt PWA", () => {
  const dir = mkdtempSync(join(tmpdir(), "pad-prebuilt-"));
  const HEAD = `<!doctype html><html><head><title>Prebuilt</title>
<link rel="apple-touch-icon" href="/icon-1a2b.png"><link rel="stylesheet" href="/chunk-c3d4.css">
<script type="module" src="/chunk-e5f6.js"></script>`;
  const HTML = `${HEAD}</head><body><div id="root"></div></body></html>`;
  // As Bun splits the PWA: the entry imports a chunk it needs at once and another when a part
  // opens, which in turn imports one more.
  const ENTRY = `import{a}from"/chunk-a1a1.js";const S=()=>import("/chunk-b2b2.js");console.log('app')`;
  let prebuilt: TestServer;
  const fetchPrebuilt = (path: string) => fetch(new URL(path, prebuilt.url));

  beforeAll(async () => {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "index.html"), HTML);
    writeFileSync(join(dir, "chunk-e5f6.js"), ENTRY);
    writeFileSync(join(dir, "chunk-a1a1.js"), "export const a=1");
    writeFileSync(join(dir, "chunk-b2b2.js"), `import"/chunk-c3c3.js";export const S=1`);
    writeFileSync(join(dir, "chunk-c3c3.js"), "export const c=1");
    writeFileSync(join(dir, "chunk-c3d4.css"), "body{margin:0}");
    writeFileSync(join(dir, "icon-1a2b.png"), PNG);
    // Not named by the page or its scripts: whatever else lies in the folder (the compiled `pad`
    // once did; an executable's holds the server's code) is not ours to serve.
    writeFileSync(join(dir, "pad"), "an executable");
    writeFileSync(join(dir, "chunk-d4d4.js"), "the server's own code");
    prebuilt = await testServer({ prebuilt: dir });
  });
  afterAll(async () => {
    await prebuilt.stop();
    rmSync(dir, { recursive: true, force: true });
  });

  test("every page's address, and a note's, serves the built page, under the policy, prefetching what loads later", async () => {
    // The lazy chunks only: fetched when the browser is idle, not run, so they cost no memory
    // until used and the service worker has them offline. What the entry imports loads anyway.
    const page = `${HEAD}<meta name="pad-auth" content="none"><link rel="prefetch" crossorigin href="/chunk-b2b2.js"><link rel="prefetch" crossorigin href="/chunk-c3c3.js"></head><body><div id="root"></div></body></html>`;
    for (const path of [...Object.values(PAGES), notePath("a_b-c123")]) {
      const res = await fetchPrebuilt(path);
      expect([path, res.status, res.headers.get("content-type")]).toEqual([
        path,
        200,
        "text/html;charset=utf-8",
      ]);
      expect(await res.text()).toBe(page);
      expect(res.headers.get("content-security-policy")).toBe(contentSecurityPolicy(false));
      // The page names hashed files; the page itself is what changes with a deploy.
      // Whatever is in front of the server adds nothing to it, such as a script the policy refuses.
      expect(res.headers.get("cache-control")).toBe("no-cache, no-transform");
    }
    const shared = await fetchPrebuilt("/s");
    expect([shared.status, await shared.text()]).toEqual([200, page]);
    expect(shared.headers.get("content-security-policy")).toBe(contentSecurityPolicy(false));
    expect(shared.headers.get("referrer-policy")).toBe("no-referrer");
  });

  test("what the page names is served for good, under its hashed name", async () => {
    const wanted: [string, string][] = [
      ["/chunk-e5f6.js", "text/javascript"],
      ["/chunk-a1a1.js", "text/javascript"],
      ["/chunk-b2b2.js", "text/javascript"],
      ["/chunk-c3c3.js", "text/javascript"],
      ["/chunk-c3d4.css", "text/css"],
      ["/icon-1a2b.png", "image/png"],
    ];
    for (const [path, type] of wanted) {
      const res = await fetchPrebuilt(path);
      expect([path, res.status, res.headers.get("content-type")?.split(";")[0]]).toEqual([
        path,
        200,
        type,
      ]);
      expect(res.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    }
    expect(await (await fetchPrebuilt("/chunk-e5f6.js")).text()).toBe(ENTRY);
  });

  test("a file neither the page nor its scripts name is not served", async () => {
    for (const path of ["/pad", "/chunk-d4d4.js"]) {
      const res = await fetchPrebuilt(path);
      expect([path, res.status, ((await res.json()) as { error: string }).error]).toEqual([
        path,
        404,
        "notFound",
      ]);
    }
  });

  test("a browser opening an address that is no page is given the app, which says so", async () => {
    const res = await fetch(new URL("/nope", prebuilt.url), { headers: { accept: "text/html" } });
    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toContain("text/html");
    expect(res.headers.get("content-security-policy")).toBe(contentSecurityPolicy(false));
    const html = await res.text();
    expect(html).toContain('name="pad-auth"');
    // Named and kept out of search results before any script runs.
    expect(html).toContain("<title>Page not found · Scratchpad</title>");
    expect(html).toContain('<meta name="robots" content="noindex">');
    // A real page is untouched.
    const home = await (await fetchPrebuilt("/notes")).text();
    expect(home).not.toContain("noindex");
  });

  test("an unknown path under /api, or one asked for by a client, stays JSON", async () => {
    const api = await fetch(new URL("/api/nope", prebuilt.url), {
      headers: { accept: "text/html" },
    });
    expect([api.status, ((await api.json()) as { error: string }).error]).toEqual([
      404,
      "notFound",
    ]);
    const post = await fetch(new URL("/nope", prebuilt.url), {
      method: "POST",
      headers: { accept: "text/html" },
    });
    expect(post.status).toBe(404);
    expect(post.headers.get("content-type")).toContain("application/json");
  });

  test("dev workbench addresses are unreachable on a prebuilt production server", async () => {
    for (const path of [
      "/_dev",
      "/_dev/components",
      "/_dev/prototypes",
      "/_dev/prototypes/starter",
    ]) {
      const res = await fetchPrebuilt(path);
      expect([path, res.status, ((await res.json()) as { error: string }).error]).toEqual([
        path,
        404,
        "notFound",
      ]);
    }
  });

  test("the API and the PWA's own files are untouched", async () => {
    expect((await fetchPrebuilt("/api/health")).status).toBe(200);
    expect((await fetchPrebuilt("/sw.js")).headers.get("cache-control")).toBe("no-store");
  });
});

describe("building the PWA before serving it", () => {
  test("bundles it into an output folder and says where, and what it built is what a server serves", async () => {
    expect(PREBUILT).toBe(join(ROOT, "dist", "web"));
    // Isolated output folder so parallel tests spawning production servers (shutdown.test.ts)
    // cannot wipe dist/web while this test is serving chunks from it.
    const out = mkdtempSync(join(tmpdir(), "pad-pwa-build-"));
    try {
      const built = await Effect.runPromise(buildPwaTo(out));
      expect(built).toBe(out);
      const builtServer = await testServer({ prebuilt: built });
      try {
        const page = await (await fetch(new URL("/", builtServer.url))).text();
        const script = /<script[^>]*src="(\/[^"]+)"/.exec(page)?.[1];
        expect(script).toBeDefined();
        const res = await fetch(new URL(script!, builtServer.url));
        expect([res.status, res.headers.get("cache-control")]).toEqual([
          200,
          "public, max-age=31536000, immutable",
        ]);
        // The build gives the tab's icon a name of its own, and other sites can still show it.
        const icon = /<link[^>]*rel="icon"[^>]*href="([^"]+)"/.exec(page)?.[1];
        const policy = async (path: string) =>
          (await fetch(new URL(path, builtServer.url))).headers.get("cross-origin-resource-policy");
        expect([await policy(icon!), await policy(script!)]).toEqual([
          "cross-origin",
          "same-origin",
        ]);
        // Split: Settings, Shared, Trash, History, the table and the markdown renderer are chunks
        // of their own, prefetched and served.
        const lazy = [...page.matchAll(/<link rel="prefetch" crossorigin href="([^"]+)">/g)].map(
          (m) => m[1]!,
        );
        expect(lazy.length).toBeGreaterThanOrEqual(4);
        const statuses = await Promise.all(
          lazy.map(async (path) => [path, (await fetch(new URL(path, builtServer.url))).status]),
        );
        expect(statuses).toEqual(lazy.map((path) => [path, 200]));
      } finally {
        await builtServer.stop();
      }
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  }, 60_000);
});
