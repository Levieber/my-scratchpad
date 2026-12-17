// What the page knows of signing in before asking the server anything: the hint the server writes
// into the page, and the marker cookie beside the session's (shared/sessions.ts).
import { AUTH_META, type AuthHint, SIGNED_IN_COOKIE } from "@/shared/sessions";

/** Undefined in a page that says nothing, such as one an earlier build left in a cache. */
export const authHint = (): AuthHint | undefined =>
  document.querySelector<HTMLMetaElement>(`meta[name="${AUTH_META}"]`)?.content as
    | AuthHint
    | undefined;

export const hasMarker = () =>
  document.cookie.split("; ").some((c) => c.startsWith(`${SIGNED_IN_COOKIE}=`));

export function clearMarker() {
  document.cookie = `${SIGNED_IN_COOKIE}=; Max-Age=0; Path=/; SameSite=Strict`;
}
