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
  backups: "/account/backups",
  members: "/account/members",
  invites: "/account/invites",
  roles: "/account/roles",
  settings: "/settings",
} as const;

export type Page = keyof typeof PAGES;

export const ACCOUNT_PAGES = [
  "account",
  "devices",
  "apps",
  "tokens",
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

/** Where an app sends a person to approve it: the consent screen, reached by that address alone. */
export const OAUTH_PAGE = "/oauth/authorize";

export const pageOf = (pathname: string): Page =>
  noteIdOf(pathname) !== null
    ? "notes"
    : ((Object.keys(PAGES) as Page[]).find(
        (p) => PAGES[p] === (pathname.replace(/\/+$/, "") || "/"),
      ) ?? "home");

/**
 * Whether the address is one the app answers: a page of its own, an open note's, or a shared
 * note's. Anything else is a place that doesn't exist, which the app says in a page of its own
 * (web/main.tsx) without asking the server anything.
 */
export const isOAuthPage = (pathname: string) =>
  (pathname.replace(/\/+$/, "") || "/") === OAUTH_PAGE;

export const isAppAddress = (pathname: string) =>
  isOAuthPage(pathname) ||
  Object.values(PAGES).includes((pathname.replace(/\/+$/, "") || "/") as (typeof PAGES)[Page]) ||
  noteIdOf(pathname) !== null ||
  shareTokenOf(pathname) !== null ||
  inviteTokenOf(pathname) !== null;

/**
 * The header a share or invite link's secret reaches the API in. Not the address, which a host's
 * request log keeps.
 */
export const LINK_HEADER = "x-pad-link";

/** An invite link's page, opened by someone without an account yet: standalone like a share page. */
export const INVITE_PAGE = "/invite/:token";

export function inviteTokenOf(pathname: string): string | null {
  return /^\/invite\/([^/]+)\/?$/.exec(pathname)?.[1] ?? null;
}

/**
 * A shared note's page, for anyone holding the link: not one of the app's pages, since it shows
 * no app (web/main.tsx). As Bun's routes write a parameter.
 */
export const SHARE_PAGE = "/s/:token";

export const sharePath = (token: string) => SHARE_PAGE.replace(":token", token);

/**
 * The token a share page's address carries, as written; null for any other address. Not checked
 * here: a link cut short or mistyped is still a share page, which the server answers with "nothing
 * shared here", rather than the app asking a visitor for a token they never had.
 */
export function shareTokenOf(pathname: string): string | null {
  return /^\/s\/([^/]+)\/?$/.exec(pathname)?.[1] ?? null;
}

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
