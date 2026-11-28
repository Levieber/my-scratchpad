import { SHARE_TOKEN } from "./ids";

/**
 * The PWA's pages and their addresses, in one place: the server serves the app at each, and the
 * app reads which one it is on. A new page, or a prefix for every address later, is one change.
 */
export const PAGES = { notes: "/", settings: "/settings" } as const;

export type Page = keyof typeof PAGES;

export const pageOf = (pathname: string): Page =>
  (Object.keys(PAGES) as Page[]).find((p) => PAGES[p] === (pathname.replace(/\/+$/, "") || "/")) ??
  "notes";

/**
 * A shared note's page, for anyone holding the link: not one of the app's pages, since it shows
 * no app (web/main.tsx). As Bun's routes write a parameter.
 */
export const SHARE_PAGE = "/s/:token";

export const sharePath = (token: string) => SHARE_PAGE.replace(":token", token);

/** The token a share page's address carries; null for any other address. */
export function shareTokenOf(pathname: string): string | null {
  const m = /^\/s\/([^/]+)\/?$/.exec(pathname);
  return m && SHARE_TOKEN.test(m[1]!) ? m[1]! : null;
}
