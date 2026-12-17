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
