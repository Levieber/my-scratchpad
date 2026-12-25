/**
 * The PWA's pages and their addresses, in one place: the server serves the app at each, and the
 * app reads which one it is on. A new page, or a prefix for every address later, is one change.
 */
export const PAGES = {
  home: "/",
  notes: "/notes",
  agents: "/agents",
  shared: "/shared",
  trash: "/trash",
  account: "/account",
  devices: "/account/devices",
  apps: "/account/apps",
  tokens: "/account/tokens",
  files: "/account/files",
  backups: "/account/backups",
  members: "/account/members",
  invites: "/account/invites",
  roles: "/account/roles",
  settings: "/settings",
  docs: "/docs",
} as const;

export type Page = keyof typeof PAGES;

export const ACCOUNT_PAGES = [
  "account",
  "devices",
  "apps",
  "tokens",
  "files",
  "backups",
  "members",
  "invites",
  "roles",
] as const;

export type AccountPage = (typeof ACCOUNT_PAGES)[number];

export const isAccountPage = (page: Page): page is AccountPage =>
  (ACCOUNT_PAGES as readonly string[]).includes(page);

/**
 * A note's address, on the notes page: `/notes/<id>`. The notes list's own parameters (search,
 * view, layout, Space, sort) stay a query beside it. As Bun's routes write a parameter.
 */
export const NOTE_PAGE = "/notes/:id";

export const notePath = (id: string) => NOTE_PAGE.replace(":id", encodeURIComponent(id));

/**
 * The id an open note's address carries, as written; null for any other address. Not checked
 * here: an id that names no note is told so by the page it opens (a note that isn't there).
 */
export function noteIdOf(pathname: string): string | null {
  const id = /^\/notes\/([^/]+)\/?$/.exec(pathname)?.[1];
  if (id === undefined) return null;
  try {
    return decodeURIComponent(id);
  } catch {
    return id;
  }
}

/** A documentation page's address: `/docs/<name>`. As Bun's routes write a parameter. */
export const DOCS_PAGE = "/docs/:name";

export const docsPath = (name: string) => DOCS_PAGE.replace(":name", encodeURIComponent(name));

/** The documentation's playground: a page of the app's own among those the server writes. */
export const PLAYGROUND = "playground";

/** The documentation page an address names; null for any other. Page names are plain words. */
export const docsNameOf = (pathname: string) =>
  /^\/docs\/([a-z-]+)\/?$/.exec(pathname)?.[1] ?? null;

/** Where an app sends a person to approve it: the consent screen, reached by that address alone. */
export const OAUTH_PAGE = "/oauth/authorize";

export const pageOf = (pathname: string): Page =>
  noteIdOf(pathname) !== null
    ? "notes"
    : docsNameOf(pathname) !== null
      ? "docs"
      : ((Object.keys(PAGES) as Page[]).find(
          (p) => PAGES[p] === (pathname.replace(/\/+$/, "") || "/"),
        ) ?? "home");

/**
 * Whether the address is one the app answers: a page of its own, an open note's, or a shared
 * note's. Anything else is a place that doesn't exist, which the app says in a page of its own
 * (app/ui/main.tsx) without asking the server anything.
 */
export const isOAuthPage = (pathname: string) =>
  (pathname.replace(/\/+$/, "") || "/") === OAUTH_PAGE;

export const isAppAddress = (pathname: string) =>
  isOAuthPage(pathname) ||
  Object.values(PAGES).includes((pathname.replace(/\/+$/, "") || "/") as (typeof PAGES)[Page]) ||
  noteIdOf(pathname) !== null ||
  docsNameOf(pathname) !== null ||
  shareTokenOf({ pathname, hash: "" }) !== null ||
  inviteTokenOf({ pathname, hash: "" }) !== null ||
  resetTokenOf({ pathname, hash: "" }) !== null;

/**
 * The header a share, invite or password reset link's secret reaches the API in. Not the address, which a host's
 * request log keeps.
 */
export const LINK_HEADER = "x-pad-link";

/** Where a page was opened: `location`, or what a test says. */
type Address = { pathname: string; hash: string };

/** The secret after `#` on `page`, or in the path under it as a standard address has it; else null. */
const secretIn = (page: string, { pathname, hash }: Address) => {
  const path = pathname.replace(/\/+$/, "");
  if (path === page) return hash.slice(1);
  const rest = path.startsWith(`${page}/`) ? path.slice(page.length + 1) : "";
  return rest && !rest.includes("/") ? rest : null;
};

/**
 * An invite link's page, opened by someone without an account yet: standalone like a share page.
 * The invite's secret follows `#`, which a browser sends to no server.
 */
export const INVITE_PAGE = "/invite";

export const invitePath = (token: string) => `${INVITE_PAGE}#${token}`;

export const inviteTokenOf = ({ pathname, hash }: Address) =>
  pathname.replace(/\/+$/, "") === INVITE_PAGE ? hash.slice(1) : null;

/** A password reset link's page, opened by someone who can't sign in: an invite's in all else. */
export const RESET_PAGE = "/reset";

export const resetPath = (token: string) => `${RESET_PAGE}#${token}`;

export const resetTokenOf = ({ pathname, hash }: Address) =>
  pathname.replace(/\/+$/, "") === RESET_PAGE ? hash.slice(1) : null;

/**
 * A shared note's page, for anyone holding the link: not one of the app's pages, since it shows
 * no app (app/ui/main.tsx). The link's secret follows `#`, which a browser sends to no server.
 */
export const SHARE_PAGE = "/s";

/** The same page at a link's standard address, with the secret in the path. */
export const STANDARD_SHARE_PAGE = `${SHARE_PAGE}/:token`;

export const LINK_PAGES = [SHARE_PAGE, STANDARD_SHARE_PAGE, INVITE_PAGE, RESET_PAGE];

/** `inPath`: as a standard address has it. */
export const sharePath = (token: string, { inPath = false } = {}) =>
  `${SHARE_PAGE}${inPath ? "/" : "#"}${token}`;

/**
 * The token a share page's address carries, as written; null for any other address. Not checked
 * here: a link cut short or mistyped is still a share page, which the server answers with "nothing
 * shared here", rather than the app asking a visitor for a token they never had.
 */
export const shareTokenOf = (address: Address) =>
  secretIn(SHARE_PAGE, address)?.split(HEADING_MARK)[0] ?? null;

/**
 * What parts a link's secret from the heading it opens at, both after the one `#` an address has:
 * a secret never has one (SHARE_TOKEN), and every chat app takes it as part of the link.
 */
const HEADING_MARK = "~";

const inItsPath = ({ pathname }: Address) => pathname.replace(/\/+$/, "") !== SHARE_PAGE;

/** The heading a share link opens at (`/s#<secret>~<heading>`), or null. */
export function shareHeadingOf(address: Address): string | null {
  if (shareTokenOf(address) === null) return null;
  const after = address.hash.slice(1);
  // With the secret in the path, all that follows `#` is the heading.
  const heading = inItsPath(address)
    ? after
    : after.split(HEADING_MARK).slice(1).join(HEADING_MARK);
  try {
    return decodeURIComponent(heading) || null;
  } catch {
    return heading;
  }
}

/** What follows the address of the share page open at `address` to open it at `heading`. */
export const shareHeadingHash = (address: Address, heading: string) => {
  const secret = inItsPath(address) ? "" : `${shareTokenOf(address)}${HEADING_MARK}`;
  return `#${secret}${encodeURIComponent(heading)}`;
};

/**
 * Dev-only workbench addresses (`/_dev/*`), served only outside production builds and never part
 * of `PAGES` or the shipped bundle.
 */
export const DEV_PAGES = [
  "/_dev",
  "/_dev/components",
  "/_dev/prototypes",
  "/_dev/prototypes/:slug",
] as const;

export type DevRoute =
  | { view: "index" }
  | { view: "components" }
  | { view: "prototypes"; slug: string | null };

/** Parses a dev-only `/_dev` address, or `null` for any other path. */
export function devRouteOf(pathname: string): DevRoute | null {
  const clean = pathname.replace(/\/+$/, "");
  if (clean === "/_dev") return { view: "index" };
  if (clean === "/_dev/components") return { view: "components" };
  if (clean === "/_dev/prototypes") return { view: "prototypes", slug: null };
  const match = /^\/_dev\/prototypes\/([^/]+)$/.exec(clean);
  if (!match?.[1]) return null;
  try {
    return { view: "prototypes", slug: decodeURIComponent(match[1]) };
  } catch {
    return { view: "prototypes", slug: match[1] };
  }
}
