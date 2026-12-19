import type { AuthorizationRequest, ConnectedApp } from "@/shared/oauth";
import type { Session } from "@/shared/sessions";

type Send = <T>(method: string, path: string, body?: unknown) => Promise<T>;

/** Who has access: the signed-in browsers, the apps signed in with OAuth and the consent screen's two calls. */
export const accessApi = (req: Send) => ({
  sessions: () => req<Session[]>("GET", "/api/sessions"),
  revokeSession: (id: string) => req<void>("DELETE", `/api/sessions/${id}`),
  /** What an app's sign-in request (the page's own query string) asks, as the server checked it. */
  authorization: (query: string) =>
    req<AuthorizationRequest>("GET", `/api/oauth/authorization${query}`),
  /** Allows or denies it: where to send the browser next. */
  answerAuthorization: (query: string, decision: "allow" | "deny", as: "human" | "app") =>
    req<{ redirect_to: string }>("POST", "/api/oauth/authorization", {
      ...Object.fromEntries(new URLSearchParams(query)),
      decision,
      as,
    }),
  grants: () => req<ConnectedApp[]>("GET", "/api/oauth/grants"),
  revokeGrant: (id: string) => req<void>("DELETE", `/api/oauth/grants/${id}`),
});
