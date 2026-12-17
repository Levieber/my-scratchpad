// What the page knows of signing in before asking the server anything: the hint the server writes
// into the page, and the marker cookie beside the session's (shared/sessions.ts).
import { AUTH_META, type AuthHint, SIGNED_IN_COOKIE } from "@/shared/sessions";

/** Undefined in a page that says nothing, which no server of this build sends. */
export const authHint = (): AuthHint | undefined =>
  document.querySelector<HTMLMetaElement>(`meta[name="${AUTH_META}"]`)?.content as
    | AuthHint
    | undefined;

/** The marker's value, another for each sign-in of this browser; undefined when signed out. */
export const marker = () =>
  document.cookie
    .split("; ")
    .find((c) => c.startsWith(`${SIGNED_IN_COOKIE}=`))
    ?.slice(SIGNED_IN_COOKIE.length + 1);

export function clearMarker() {
  document.cookie = `${SIGNED_IN_COOKIE}=; Max-Age=0; Path=/; SameSite=Strict`;
}
