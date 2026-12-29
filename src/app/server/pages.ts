// The PWA's pages, with the Content-Security-Policy they are served under. Note bodies are written
// by agents and may one day be written by other people; the renderer escapes their HTML and drops
// executable links (editor/ui/components/note-markdown.tsx), and this policy is the second line:
// only this site's own scripts run, and the page talks to nothing else.
//
// Bun bundles the app from the HTML import and serves it itself, ahead of the Effect router, with
// no way to add a header. So the bundle answers at an address of its own, unguessable and new on
// each start, and every page's address fetches it from there over loopback and adds the policy.
//
// Given an app built ahead of time, none of that is needed: its page is read once and served under
// the policy, and each file it names is served as it is. That is a folder built at start
// (pwa-build.ts), or the files an executable carries (scripts/builds.ts), which Bun lists itself.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

import type { Server } from "bun";

import homepage from "@/app/ui/index.html";
import { AUTH_META, type AuthHint } from "@/modules/access/domain/sessions";
import {
  DEV_PAGES,
  DOCS_PAGE,
  INVITE_PAGE,
  RESET_PAGE,
  NOTE_PAGE,
  PAGES,
  SHARE_PAGE,
  shareTokenOf,
  STANDARD_SHARE_PAGE,
} from "@/shared/domain/pages";

import { securityHeaders } from "./security-headers";

const POLICY = {
  "default-src": ["'self'"],
  "script-src": ["'self'"],
  // Base UI and Sonner position and inject their styles at run time.
  "style-src": ["'self'", "'unsafe-inline'"],
  // A note shows only the images kept on this site; one from elsewhere is a link to it
  // (markdown-elements.tsx), so nothing loads from an address a note names.
  "img-src": ["'self'", "data:", "blob:"],
  "font-src": ["'self'", "data:"],
  "connect-src": ["'self'"],
  "manifest-src": ["'self'"],
  "worker-src": ["'self'"],
  "object-src": ["'none'"],
  "base-uri": ["'none'"],
  "form-action": ["'self'"],
  "frame-ancestors": ["'none'"],
};

// The dev server adds an inline script to the page and talks to it over a WebSocket (HMR).
const DEVELOPMENT = {
  ...POLICY,
  "script-src": ["'self'", "'unsafe-inline'"],
  "connect-src": ["'self'", "ws:", "wss:"],
};

export const contentSecurityPolicy = (development: boolean) =>
  Object.entries(development ? DEVELOPMENT : POLICY)
    .map(([directive, sources]) => `${directive} ${sources.join(" ")}`)
    .join("; ");

/**
 * Said with every page's caching: what stands in front of the server hands the page over as it is.
 * Cloudflare otherwise writes a script into it, which the policy above refuses in every visitor's
 * console (https://developers.cloudflare.com/cloudflare-challenges/challenge-types/javascript-detections/).
 * It doesn't compress the page either, which is small: the scripts and styles still are.
 */
const AS_IT_IS = "no-transform";

const HASHED = { "cache-control": "public, max-age=31536000, immutable" };

// A shared note's page may carry its token in its address: no link on it tells another site where
// it came from, and no search engine lists it, whoever posted the link where.
const SHARED = { "referrer-policy": "no-referrer", "x-robots-tag": "noindex, nofollow" };

/** Who the pages are served to: whether the server asks for a token, and its public origin. */
type Auth = { token: boolean; publicUrl?: string | undefined };

/**
 * What the server says of a page before any script runs, which the app then keeps right (the app's
 * title.hook.ts): its title in the tab and whether a search engine may list it. Only English, the
 * one language the server writes in; the app words the tab again in the person's.
 */
type Metadata = { title?: string; robots?: string };

const escaped = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

// Says nothing of who asks: the service worker keeps one page for everyone (public/sw.js).
const hinted = (html: string, { token }: Auth, more = "", { title, robots }: Metadata = {}) => {
  const hint: AuthHint = token ? "required" : "none";
  const meta = robots ? `<meta name="robots" content="${escaped(robots)}">` : "";
  const named = title
    ? html.replace(/<title>[^<]*<\/title>/, `<title>${escaped(title)}</title>`)
    : html;
  return named.replace(
    "</head>",
    `<meta name="${AUTH_META}" content="${hint}">${meta}${more}</head>`,
  );
};

/** What a chat app shows of a shared note's link (sharing/server/shares.ts). */
type LinkPreview = { title: string; description: string };

/** The preview of the link with this secret; null for one that has none, whatever the reason. */
type PreviewOf = (token: string) => Promise<LinkPreview | null>;

/**
 * A shared note's page naming the note, for what reads a page without running it. Its words are
 * anyone's: put in by a function, as `$'` in a replacement's text would copy in the page around it.
 */
function withPreview(html: string, { title, description }: LinkPreview) {
  const name = escaped(title || "Shared note");
  const tags = [
    `<meta property="og:type" content="article">`,
    `<meta property="og:site_name" content="Scratchpad">`,
    `<meta property="og:title" content="${name}">`,
    `<meta name="twitter:card" content="summary">`,
    ...(description
      ? ['name="description"', 'property="og:description"'].map(
          (key) => `<meta ${key} content="${escaped(description)}">`,
        )
      : []),
  ].join("");
  return html
    .replace(/<title>[^<]*<\/title>/, () => `<title>${name}</title>`)
    .replace("</head>", () => `${tags}</head>`);
}

/**
 * A share link's page, without what stands for the app until its code has run (#boot, index.html):
 * a visitor opens a note, whose own first render is the sheet it will be on.
 */
const bootless = (html: string) =>
  new HTMLRewriter().on("#boot", { element: (el) => void el.remove() }).transform(html);

/** The page of an address that is none: not to be listed, and named for what it says. */
const MISSING: Metadata = { title: "Page not found · Scratchpad", robots: "noindex" };

/** The page as the answer to an address that is none: the same document, which says so itself. */
const notFound = (page: Response) =>
  new Response(page.body, { status: 404, headers: page.headers });

/** The app as Bun built it ahead of time, when this is an executable (`files` exists only then). */
const EMBEDDED = homepage.files ? dirname(homepage.index) : undefined;

/** Whether the PWA was bundled into this executable, so there is nothing to build at start. */
export const embeddedPwa = EMBEDDED !== undefined;

// Files as the build names them (publicPath "/"): in the page, and in its scripts, where a static
// import reads `from"/chunk-….js"` (or `import"/…"`) and a lazy one `import("/chunk-….js")`.
const IN_PAGE = /(?:src|href)="\/([^"?#/][^"?#]*)"/g;
const IN_SCRIPT = /"\/([\w.-]+\.(?:js|css))"/g;
const STATIC_IMPORT = /(?:from|import)\s*"\/([\w.-]+\.js)"/g;

const names = (text: string, pattern: RegExp) => [...text.matchAll(pattern)].map((m) => m[1]!);

/**
 * What the page names, and what its scripts name in turn, followed to the end: the chunks behind
 * its `React.lazy` boundaries (the PWA is split, scripts/builds.ts). Only those: the folder may
 * hold more (the compiled `pad` was built into it once; an executable's holds the server's own
 * code), and none of that is ours to serve. `lazy` is what the page doesn't load as it opens.
 */
function builtFiles(dir: string, html: string) {
  const read = (name: string) => {
    const path = join(dir, name);
    return name.endsWith(".js") && existsSync(path) ? readFileSync(path, "utf8") : "";
  };
  const named = names(html, IN_PAGE);
  const served = new Set(named);
  const eager = new Set(named);
  for (const name of served)
    for (const found of names(read(name), IN_SCRIPT))
      if (existsSync(join(dir, found))) served.add(found);
  for (const name of eager) for (const found of names(read(name), STATIC_IMPORT)) eager.add(found);
  return { served: [...served], lazy: [...served].filter((name) => !eager.has(name)) };
}

/**
 * The built page under the policy, and one route per file it serves. The chunks it loads only when
 * a part of it opens (Settings, History, the Read view) are named as prefetches: the browser
 * fetches them when idle without running them, so they cost no memory until used, and the service
 * worker, which caches at run time only (public/sw.js), still has them once the device is offline.
 */
function builtRoutes(dir: string, html: string, csp: string, auth: Auth) {
  const { served, lazy } = builtFiles(dir, html);
  const prefetch = lazy.map((name) => `<link rel="prefetch" crossorigin href="/${name}">`).join("");
  const body = hinted(html, auth, prefetch);
  const missingBody = hinted(html, auth, prefetch, MISSING);
  const page =
    (extra: Record<string, string> = {}, text = body) =>
    () =>
      new Response(text, {
        headers: {
          "content-type": "text/html;charset=utf-8",
          "content-security-policy": csp,
          "cache-control": `no-cache, ${AS_IT_IS}`,
          ...securityHeaders({ publicUrl: auth.publicUrl }),
          ...extra,
        },
      });
  return {
    routes: {
      ...Object.fromEntries(
        served.map((name) => [
          `/${name}`,
          () =>
            new Response(Bun.file(join(dir, name)), {
              headers: {
                ...securityHeaders({ publicUrl: auth.publicUrl, path: `/${name}` }),
                ...HASHED,
              },
            }),
        ]),
      ),
      ...Object.fromEntries(Object.values(PAGES).map((path) => [path, page()])),
      [NOTE_PAGE]: page(),
      [DOCS_PAGE]: page(),
      [INVITE_PAGE]: page(SHARED),
      [RESET_PAGE]: page(SHARED),
    },
    share: page(SHARED, bootless(body)),
    missing: async () => notFound(page({}, missingBody)()),
  };
}

/**
 * The pages: Bun's `routes`, and `missing`, the same document answering an address that is no page
 * of the app (a browser asking for one is told so by the app itself, app/ui/main.tsx). With `prebuilt` (the folder of a build), its files; in an executable, the files
 * it carries; otherwise the bundle at its own address, and each page's address serving it with
 * the policy. A shared note's page (shared/domain/pages.ts) is the same document, which shows only it.
 */
export function pagesOf(
  development: boolean,
  prebuilt: string | undefined,
  auth: Auth,
  previewOf: PreviewOf = async () => null,
) {
  const { routes, share, missing } = appPagesOf(development, prebuilt, auth);
  /** With its secret in the path, the server knows which note a link is of before the page runs. */
  const standard = async (req: Request, server: Pick<Server<unknown>, "url">) => {
    const page = await share(req, server);
    const preview = await previewOf(
      shareTokenOf({ pathname: new URL(req.url).pathname, hash: "" }) ?? "",
    );
    if (!preview) return page;
    const headers = new Headers(page.headers);
    // Kept nowhere, so nothing names the note once its link is revoked.
    headers.set("cache-control", `no-store, ${AS_IT_IS}`);
    return new Response(withPreview(await page.text(), preview), { headers });
  };
  return { routes: { ...routes, [SHARE_PAGE]: share, [STANDARD_SHARE_PAGE]: standard }, missing };
}

/** Every page that is the same for whoever opens it, and what all share links' pages start as. */
function appPagesOf(development: boolean, prebuilt: string | undefined, auth: Auth) {
  const csp = contentSecurityPolicy(development);
  if (prebuilt)
    return builtRoutes(prebuilt, readFileSync(join(prebuilt, "index.html"), "utf8"), csp, auth);
  if (EMBEDDED) return builtRoutes(EMBEDDED, readFileSync(homepage.index, "utf8"), csp, auth);
  const bundle = `/_app/${crypto.randomUUID()}`;
  // Only the server's address is read, so any Bun server will do.
  const page =
    (extra: Record<string, string> = {}, meta?: Metadata, boot = true) =>
    async (_req: unknown, server: Pick<Server<unknown>, "url">) => {
      const res = await fetch(new URL(bundle, server.url));
      const headers = new Headers(res.headers);
      // They describe the bundle's body, which the hint changes.
      headers.delete("content-length");
      headers.delete("etag");
      headers.set("content-security-policy", csp);
      headers.delete("server");
      headers.delete("x-powered-by");
      for (const [name, value] of Object.entries(securityHeaders({ publicUrl: auth.publicUrl })))
        headers.set(name, value);
      for (const [name, value] of Object.entries(extra)) headers.set(name, value);
      const html = hinted(await res.text(), auth, "", meta);
      return new Response(boot ? html : bootless(html), {
        status: res.status,
        headers,
      });
    };
  // Dev workbench routes are served only by the dev server, never in production or prebuilt bundles.
  const devRoutes =
    development && process.env.NODE_ENV !== "production"
      ? Object.fromEntries(DEV_PAGES.map((path) => [path, page()]))
      : {};
  return {
    routes: {
      [bundle]: homepage,
      ...Object.fromEntries(Object.values(PAGES).map((path) => [path, page()])),
      [NOTE_PAGE]: page(),
      [DOCS_PAGE]: page(),
      ...devRoutes,
      [INVITE_PAGE]: page(SHARED),
      [RESET_PAGE]: page(SHARED),
    },
    share: page(SHARED, undefined, false),
    missing: async (origin: string) =>
      notFound(await page({}, MISSING)(undefined, { url: new URL(origin) })),
  };
}

export const pageRoutes = (development: boolean, prebuilt: string | undefined, auth: Auth) =>
  pagesOf(development, prebuilt, auth).routes;
