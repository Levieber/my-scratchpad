// Stands in for Raycast in a page: it draws what a command of the extension gives it as plain HTML,
// so that a test can read and press it. It shows what the extension asks for, and nothing about how
// Raycast itself behaves, which only Raycast shows. It has what the screens under test use: a name
// it lacks fails the build, and a component it lacks fails the page.
import { type ComponentType, createContext, type ReactNode, useContext } from "react";
import { createRoot } from "react-dom/client";

type Button = { title: string; onAction: (toast: ToastShown) => void };
type ToastOptions = {
  style?: string;
  title: string;
  message?: string | undefined;
  primaryAction?: Button | undefined;
  secondaryAction?: Button | undefined;
};
type ToastShown = ToastOptions & { hide: () => Promise<void> };
type Asked = { url: string; approve: (code: string) => void; refuse: () => void };
type Alerted = { title: string; button: string; answer: (yes: boolean) => void };

/** What a test reads and does beyond the page, as `window.raycast`. */
export type Raycast = {
  copied: string[];
  /** The short messages left over a closed window. */
  said: string[];
  settingsOpened: number;
  /** A command without a screen has done all it does. */
  ended?: boolean;
  asked?: Asked | undefined;
};

const raycast: Raycast = { copied: [], said: [], settingsOpened: 0 };
Object.assign(window, { raycast });

const root = createRoot(document.querySelector("main")!);
let command: ReactNode;
let pushed: ReactNode[] = [];
let toast: ToastShown | undefined;
let alerted: Alerted | undefined;

const Depth = createContext(0);

function draw() {
  const screens = command ? [command, ...pushed] : [];
  root.render(
    <>
      {screens.map((screen, depth) => (
        // Those underneath stay alive, as a list does while a form is open over it.
        // oxlint-disable-next-line react/no-array-index-key -- a screen is its place in the stack
        <section key={depth} hidden={depth < screens.length - 1}>
          <Depth value={depth}>{screen}</Depth>
        </section>
      ))}
      {!command && <h1>Raycast</h1>}
      {toast && (
        <output>
          {toast.title} {toast.message}
          {[toast.primaryAction, toast.secondaryAction].map(
            (button) =>
              button && (
                <button key={button.title} onClick={() => button.onAction(toast!)}>
                  {button.title}
                </button>
              ),
          )}
        </output>
      )}
      {alerted && (
        <div role="alertdialog" aria-label={alerted.title}>
          <button onClick={() => alerted!.answer(true)}>{alerted.button}</button>
        </div>
      )}
      {raycast.asked && (
        <dialog open aria-label="Sign in">
          Connect Raycast
        </dialog>
      )}
    </>,
  );
}

/** Opens a command, as choosing it in Raycast does. */
export function run(Command: ComponentType<never>) {
  const Opened = Command as ComponentType<{ arguments: object }>;
  command = <Opened arguments={{}} />;
  draw();
}

/** Runs a command that has no screen, with `?text=` as whatever it takes: typed, selected or copied. */
export async function runWithoutScreen(
  action: (props: { arguments: { text: string } }) => Promise<void>,
) {
  draw();
  await action({ arguments: { text: givenText() } });
  raycast.ended = true;
}
const givenText = () => new URLSearchParams(location.search).get("text") ?? "";
export const getSelectedText = async () => givenText();
export const showHUD = async (message: string) => void raycast.said.push(message);

export async function popToRoot() {
  command = undefined;
  pushed = [];
  draw();
}

export function useNavigation() {
  const depth = useContext(Depth);
  return {
    push: (screen: ReactNode) => {
      pushed = [...pushed.slice(0, depth), screen];
      draw();
    },
    pop: () => {
      pushed = pushed.slice(0, Math.max(0, depth - 1));
      draw();
    },
  };
}

export const Toast = { Style: { Animated: "animated", Success: "success", Failure: "failure" } };

export async function showToast(options: ToastOptions) {
  const hide = async () => {
    toast = undefined;
    draw();
  };
  // The extension changes the toast it was given, and the screen follows.
  toast = new Proxy<ToastShown>(
    { ...options, hide },
    {
      set(shown, key, value) {
        Reflect.set(shown, key, value);
        draw();
        return true;
      },
    },
  );
  draw();
  return toast;
}

export const Alert = { ActionStyle: { Destructive: "destructive", Default: "default" } };

export const confirmAlert = (asked: { title: string; primaryAction: { title: string } }) =>
  new Promise<boolean>((done) => {
    const answer = (yes: boolean) => {
      alerted = undefined;
      draw();
      done(yes);
    };
    alerted = { title: asked.title, button: asked.primaryAction.title, answer };
    draw();
  });

export const Clipboard = {
  copy: async (text: string) => void raycast.copied.push(text),
  readText: async () => givenText(),
};
export const open = async () => {};
export const openExtensionPreferences = async () => void raycast.settingsOpened++;
export const getPreferenceValues = () => ({ url: location.origin });

/** What the extension keeps, in the browser's storage: a command and the widget are two pages, and share it. */
const kept = (place: string) => ({
  get: (key: string) => localStorage.getItem(`${place} ${key}`) ?? undefined,
  set: (key: string, value: string) => localStorage.setItem(`${place} ${key}`, value),
  remove: (key: string) => localStorage.removeItem(`${place} ${key}`),
});

const stored = kept("stored");
export const LocalStorage = {
  getItem: async (key: string) => stored.get(key),
  setItem: async (key: string, value: string) => stored.set(key, value),
  removeItem: async (key: string) => stored.remove(key),
};

export class Cache {
  readonly #kept;
  readonly #heard = new Set<() => void>();
  constructor({ namespace = "" }: { namespace?: string | undefined } = {}) {
    this.#kept = kept(`cache ${namespace}`);
  }
  get = (key: string) => this.#kept.get(key);
  set = (key: string, value: string) => {
    this.#kept.set(key, value);
    for (const hear of this.#heard) hear();
  };
  remove = (key: string) => this.#kept.remove(key);
  subscribe = (hear: () => void) => {
    this.#heard.add(hear);
    return () => void this.#heard.delete(hear);
  };
}

type Request = {
  endpoint: string;
  clientId: string;
  scope: string;
  extraParameters: Record<string, string>;
};
type Tokens = { accessToken: string; refreshToken: string; expiresIn: number };

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");

const TOKENS = "tokens";

class PKCEClient {
  getTokens = async () => {
    const tokens = stored.get(TOKENS);
    if (!tokens) return undefined;
    const { updatedAt, ...rest } = JSON.parse(tokens) as Tokens & { updatedAt: string };
    return { ...rest, updatedAt: new Date(updatedAt) };
  };
  setTokens = async (tokens: Tokens) =>
    stored.set(TOKENS, JSON.stringify({ ...tokens, updatedAt: new Date() }));
  removeTokens = async () => stored.remove(TOKENS);
  authorizationRequest = async ({ endpoint, clientId, scope, extraParameters }: Request) => {
    const codeVerifier = base64url(crypto.getRandomValues(new Uint8Array(48)));
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(codeVerifier));
    const redirectURI = "raycast://oauth?package_name=Extension";
    const asked = new URLSearchParams({
      response_type: "code",
      client_id: clientId,
      redirect_uri: redirectURI,
      code_challenge: base64url(new Uint8Array(hash)),
      code_challenge_method: "S256",
      state: "raycast",
      scope,
      ...extraParameters,
    });
    return { codeVerifier, redirectURI, url: `${endpoint}?${asked}` };
  };
  /** Waits on the sign-in screen until the test approves, as Raycast waits for the browser. */
  authorize = ({ url }: { url: string }) =>
    new Promise<{ authorizationCode: string }>((done, failed) => {
      const close = () => {
        raycast.asked = undefined;
        draw();
      };
      const approve = (authorizationCode: string) => {
        close();
        done({ authorizationCode });
      };
      const refuse = () => {
        close();
        failed(new Error("Authorization cancelled"));
      };
      raycast.asked = { url, approve, refuse };
      draw();
    });
}
export const OAuth = { PKCEClient, RedirectMethod: { App: "app" } };

/** Names that only choose a look or a key: any of them, however deep, is there. */
const anything: object = new Proxy(
  {},
  { get: (_, key) => (key === "toString" ? () => "" : anything) },
);
export const Icon = anything;
export const Keyboard = anything;

export const LaunchType = { UserInitiated: "userInitiated", Background: "background" };
export const environment = { launchType: LaunchType.UserInitiated, commandMode: "view" };
export const launchCommand = async () => {};

// Raycast's library asks for these as it loads, for hooks that no screen here uses.
export { anything as AI, anything as Color, anything as MenuBarExtra };

type Inside = { children?: ReactNode };
type Titled = Inside & { title: string };
const Shown = ({ children }: Inside) => children;
const Nothing = () => null;

const Act = ({ title, onAction }: { title: string; onAction?: () => void }) => (
  <button type="button" onClick={onAction}>
    {title}
  </button>
);

function Push({
  title,
  target,
  onPush,
}: {
  title: string;
  target: ReactNode;
  onPush?: () => void;
}) {
  const { push } = useNavigation();
  const go = () => {
    onPush?.();
    push(target);
  };
  return <Act title={title} onAction={go} />;
}

type Values = Record<string, string | string[]>;

const valuesOf = (form: HTMLFormElement): Values =>
  Object.fromEntries(
    [...form.elements].flatMap((field): [string, string | string[]][] => {
      if (field instanceof HTMLSelectElement)
        return [[field.name, [...field.selectedOptions].map((option) => option.value)]];
      if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)
        return [[field.name, field.value]];
      return [];
    }),
  );

const SubmitForm = ({ title, onSubmit }: { title: string; onSubmit: (values: Values) => void }) => (
  <button type="button" onClick={(e) => onSubmit(valuesOf(e.currentTarget.form!))}>
    {title}
  </button>
);

export const Action = Object.assign(Act, {
  Style: anything,
  Push,
  SubmitForm,
  OpenInBrowser: Act,
  CopyToClipboard: Act,
});

export const ActionPanel = Object.assign(Shown, { Section: Shown, Submenu: Shown });

type Item = { title: string; detail?: ReactNode; actions?: ReactNode };
const ListItem = ({ title, detail, actions }: Item) => (
  <li aria-label={title}>
    {title} {detail} {actions}
  </li>
);
const Detail = Object.assign(({ markdown }: { markdown?: string }) => <p>{markdown}</p>, {
  // Built by the screen and drawn by nobody: the names have to be there.
  Metadata: Object.assign(Nothing, {
    Label: Nothing,
    TagList: Object.assign(Nothing, { Item: Nothing }),
  }),
});

export const List = Object.assign(({ children }: Inside) => <ul>{children}</ul>, {
  Section: Shown,
  Item: Object.assign(ListItem, { Detail }),
  EmptyView: ({ title, actions }: Item) => (
    <div>
      <h2>{title}</h2>
      {actions}
    </div>
  ),
});

type Field = {
  id: string;
  title: string;
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
};
const written = ({ id, title, value, defaultValue, onChange }: Field) => ({
  name: id,
  "aria-label": title,
  ...(value === undefined ? { defaultValue } : { value }),
  onChange: (e: { currentTarget: { value: string } }) => onChange?.(e.currentTarget.value),
});

const Tags = ({ id, title, children }: Titled & { id: string }) => (
  <select multiple name={id} aria-label={title}>
    {children}
  </select>
);
const Tag = ({ value, title }: { value: string; title: string }) => (
  <option value={value}>{title}</option>
);

export const Form = Object.assign(
  ({ children, actions }: Inside & { actions: ReactNode }) => (
    <form>
      {children} {actions}
    </form>
  ),
  {
    TextField: (field: Field) => <input {...written(field)} />,
    TextArea: (field: Field) => <textarea {...written(field)} />,
    TagPicker: Object.assign(Tags, { Item: Tag }),
  },
);

type Card = { title: string; subtitle?: string; actions?: ReactNode };
const Row = ({ title, subtitle, actions }: Card) => (
  <li aria-label={title}>
    {title} {subtitle} {actions}
  </li>
);
const Empty = ({ title, subtitle }: Card) => (
  <div>
    <h2>{title}</h2> {subtitle}
  </div>
);

export const Widget = {
  List: Object.assign(
    ({ children, actions }: Inside & { actions: ReactNode }) => (
      <div>
        <ul>{children}</ul> {actions}
      </div>
    ),
    { Item: Row },
  ),
  EmptyState: Empty,
  // The card of a widget set to one note, which the tests leave at its usual count.
  Status: Nothing,
};
