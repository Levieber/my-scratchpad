// A signed-in browser, as the API answers it.

/** Days without use after which a session ends. */
export const SESSION_DAYS = 30;

export type Session = {
  id: string;
  /** The browser's User-Agent at sign-in, for naming the device. */
  user_agent: string;
  created_at: string;
  last_used_at: string;
  expires_at: string;
  /** The session this request came with. */
  current: boolean;
};

/**
 * A cookie the page can read, holding no secret, beside the session's: with it the app knows,
 * before asking the server anything, whether to show itself or to ask for the token, and whose
 * edits it holds: `<another for each sign-in>.<account id>`. Proof of nothing: only the session's
 * cookie, which the page can't read, is checked.
 */
export const SIGNED_IN_COOKIE = "pad_signed_in";

/** The `<meta>` of the served page saying whether the server asks for a token. */
export const AUTH_META = "pad-auth";
export type AuthHint = "required" | "none";
