// Raycast's side of the connection: the server's address from the preferences, the sign-in through
// Raycast's OAuth overlay, and the tokens in its encrypted storage, which every command and the
// widget share. The requests themselves are client.ts.
import { Cache, getPreferenceValues, LocalStorage, OAuth } from "@raycast/api";

import { discover, exchangeCode, register } from "@/client/oauth";
import { HINTS, type StoredOAuth } from "@/modules/access/domain/oauth";

import {
  type Auth,
  CLIENT_NAME,
  connect,
  createApi,
  ScratchpadError,
  SCOPES,
  serverUrl,
} from "./client";

export {
  describeError,
  describeSaved,
  describeSearch,
  notePreview,
  PAGE_SIZE,
  pageOf,
  ScratchpadError,
  type Note,
  type Revision,
  type Template,
  type View,
} from "./client";

/**
 * Where the server sends the person back after they approve: Raycast's own scheme, the same for
 * every extension. The person trusts it once, under Account & access › Connected apps.
 */
export const REDIRECT_URI = "raycast://oauth?package_name=Extension";

const url = serverUrl(getPreferenceValues<Preferences>().url);

const oauth = new OAuth.PKCEClient({
  redirectMethod: OAuth.RedirectMethod.App,
  providerName: "Scratchy",
  providerIcon: "extension-icon.png",
  providerId: "scratchy",
  description: `Connect Raycast to ${url}. If the server says the address isn't trusted, add ${REDIRECT_URI} under Account & access › Connected apps › Trusted redirect URIs, then connect again.`,
});

// The tokens are Raycast's; which app and server they belong to is kept beside them.
const CLIENT_KEY = "signed-in";
const LOCK_KEY = "renewing";

// Whose notes the widget keeps between refreshes: read at once, which LocalStorage can't be.
const cache = new Cache();
const ACCOUNT_KEY = "account";

/** Names the server and the sign-in, for what is kept of one never to show under another. */
export const account = () => `${url} ${cache.get(ACCOUNT_KEY) ?? ""}`;

type SignedIn = { url: string; client_id: string };

type Mark = { id: string; until: number };

const parse = (text: string | undefined): unknown => {
  try {
    return text === undefined ? undefined : JSON.parse(text);
  } catch {
    return undefined;
  }
};

const lockMark = async () =>
  parse(await LocalStorage.getItem<string>(LOCK_KEY)) as Mark | undefined;

const sleep = (ms: number) =>
  new Promise<void>((done) => {
    setTimeout(done, ms);
  });

// Every request a renewal makes gives up after 10 s (client/oauth.ts): a lock older than this was
// left by a process that ended holding it.
const LOCK_MS = 30_000;

/**
 * Raycast's storage has no atomic take, so this lock is taken by writing a mark and finding it
 * still there a moment later. Two takers in that moment are rare (the widget refreshes every 15
 * minutes), and the one that loses then finds the new tokens when it reads them.
 */
async function withLock<A>(run: () => Promise<A>): Promise<A> {
  const mine = crypto.randomUUID();
  const giveUp = Date.now() + LOCK_MS / 2;
  while (Date.now() < giveUp) {
    const held = await lockMark();
    if (!held || held.until < Date.now()) {
      const mark: Mark = { id: mine, until: Date.now() + LOCK_MS };
      await LocalStorage.setItem(LOCK_KEY, JSON.stringify(mark));
      await sleep(50);
      if ((await lockMark())?.id === mine) break;
    }
    await sleep(100);
  }
  try {
    return await run();
  } finally {
    if ((await lockMark())?.id === mine) await LocalStorage.removeItem(LOCK_KEY);
  }
}

async function read(): Promise<StoredOAuth | undefined> {
  const signedIn = parse(await LocalStorage.getItem<string>(CLIENT_KEY)) as SignedIn | undefined;
  const tokens = await oauth.getTokens();
  // Tokens for another server are no sign-in for this one: the address changed since.
  if (!signedIn || signedIn.url !== url || !tokens?.refreshToken) return undefined;
  return {
    client_id: signedIn.client_id,
    access_token: tokens.accessToken,
    refresh_token: tokens.refreshToken,
    expires_at: tokens.updatedAt.getTime() + (tokens.expiresIn ?? 0) * 1000,
  };
}

async function write(next: StoredOAuth) {
  await oauth.setTokens({
    accessToken: next.access_token,
    refreshToken: next.refresh_token,
    expiresIn: Math.max(0, Math.floor((next.expires_at - Date.now()) / 1000)),
  });
  await LocalStorage.setItem(CLIENT_KEY, JSON.stringify({ url, client_id: next.client_id }));
  cache.set(ACCOUNT_KEY, next.client_id);
}

async function clear() {
  await oauth.removeTokens();
  await LocalStorage.removeItem(CLIENT_KEY);
  cache.remove(ACCOUNT_KEY);
}

/**
 * A new sign-in: registers this server's client (a new one each time, so none is ever stale), and
 * opens the consent screen with You chosen as the author, since the person writes through Raycast.
 */
async function signIn(): Promise<StoredOAuth> {
  const endpoints = await discover(url);
  const clientId = await register(endpoints, REDIRECT_URI, CLIENT_NAME);
  const request = await oauth.authorizationRequest({
    endpoint: endpoints.authorization_endpoint,
    clientId,
    scope: SCOPES.join(" "),
    extraParameters: { [HINTS.author]: "human" },
  });
  // The docs name the address to trust: if Raycast ever sends another, saying so beats a refusal.
  if (request.redirectURI !== REDIRECT_URI)
    throw new ScratchpadError(
      "redirect",
      `Raycast sends sign-ins back to ${request.redirectURI}, not ${REDIRECT_URI}: trust that one instead`,
      0,
    );
  const { authorizationCode } = await oauth.authorize(request);
  return exchangeCode(endpoints, {
    clientId,
    code: authorizationCode,
    redirectUri: request.redirectURI,
    verifier: request.codeVerifier,
  });
}

const auth: Auth = { withLock, read, write, clear, signIn };

const connection = connect(url, auth);

export const { signOut } = connection;

export const {
  noteUrl,
  viewUrl,
  trashUrl,
  listNotes,
  getNote,
  createNote,
  updateNote,
  appendNote,
  deleteNote,
  restoreNote,
  previewLinkRename,
  renameLinks,
  listPins,
  pinNote,
  unpinNote,
  listTemplates,
  listRevisions,
  getRevision,
  listTags,
  listViews,
  shareNote,
  unshareNote,
} = createApi(connection);

/**
 * The API for the widget, which can't show the consent screen: without a sign-in it says to sign
 * in from a command instead.
 */
export const widgetApi = createApi(
  connect(url, {
    ...auth,
    signIn: () =>
      Promise.reject(new ScratchpadError("unauthorized", "Open Search Notes to sign in", 401)),
  }),
);
