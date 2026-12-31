// The list of settings against the code that reads them and the files a person reads them in.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";

import { settingsFiles } from "@scripts/settings";
import { propertyReads } from "@test/property-reads";
import { ROOT } from "@test/support";
import { Glob } from "bun";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Effect from "effect/Effect";

import { Author } from "@/cli/root";
import { ClientConfig, givenModel, releasesApi, updateCheckOff } from "@/config/client";
import { configFile } from "@/config/env";
import { ServerConfig } from "@/config/server";
import { type Setting, type SettingName, SETTINGS } from "@/config/settings";

const LISTED = Object.entries<Setting>(SETTINGS) as [SettingName, Setting][];
const text = (file: string) => readFileSync(join(ROOT, file), "utf8");
const filesOf = (...globs: string[]) =>
  globs
    .flatMap((glob) => [...new Glob(glob).scanSync({ cwd: ROOT, dot: true })])
    .filter((file) => !/(^|\/)(node_modules|dist|\.alchemy)\//.test(file))
    .toSorted();

/** Names that start with one of these are ours, or of a platform we deploy to, wherever they are written. */
const OURS = /^(?:PAD|SCRATCHPAD|E2E|PROPERTY|RAILWAY|CLOUDFLARE)_[A-Z0-9_]*[A-Z0-9]$/;

/** The variables that `source` names to read or to set, however it reaches the environment. */
function namesIn(file: string, source: string): string[] {
  if (file.endsWith(".sh"))
    return [...source.matchAll(/\$\{?([A-Z][A-Z0-9_]+)|--env ([A-Z][A-Z0-9_]+)/g)]
      .map(([, read, passed]) => (read ?? passed)!)
      .filter((name) => OURS.test(name));
  const direct = propertyReads(file, source).flatMap(
    (read) => /^(?:(?:process|Bun)\.)?env\.([A-Z]\w+)$/.exec(read)?.[1] ?? [],
  );
  const written = [...source.matchAll(/["']([A-Z][A-Z0-9_]+)["']/g)]
    .map(([, name]) => name!)
    .filter((name) => OURS.test(name) || name in SETTINGS);
  return [...new Set([...direct, ...written])];
}

/** Named in code, and not a variable that anything reads. */
const NOT_SETTINGS: Record<string, string> = {
  PAD_BACKUP: "what the names of a bucket's settings start with",
  PAD_FILE: "the same, for the bucket of files alone",
  FROM_DOTENV: "a made-up one, to see that a `.env` isn't read",
};

/** Read by a package that `.infra/` runs, not by a line of ours. */
const BY_PACKAGES: Partial<Record<SettingName, string>> = {
  RAILWAY_API_TOKEN: "@alchemy.run/railway",
  CLOUDFLARE_API_TOKEN: "@alchemy.run/cloudflare",
  CLOUDFLARE_ACCOUNT_ID: "@alchemy.run/cloudflare",
};

const CODE = filesOf("{src,integrations,scripts,test}/**/*.{ts,tsx,sh}", ".infra/*.ts").filter(
  (file) => file !== "src/config/settings.ts" && file !== "test/settings.test.ts",
);

/** What `read` asks the environment for, whatever way its names are put together. */
async function asked(
  read: (provider: ConfigProvider.ConfigProvider) => Effect.Effect<unknown, unknown>,
  set: Record<string, string>,
) {
  const names = new Set<string>();
  const given = ConfigProvider.fromEnvRecord(set);
  const provider = ConfigProvider.make((path) => {
    names.add(path.join("_"));
    return given.load(path);
  });
  await Effect.runPromise(read(provider));
  return [...names];
}

const bucket = (prefix: "PAD_BACKUP" | "PAD_FILE") => ({
  [`${prefix}_BUCKET`]: "notes",
  [`${prefix}_ENDPOINT`]: "https://s3.example.com",
  [`${prefix}_ACCESS_KEY_ID`]: "id",
  [`${prefix}_SECRET_ACCESS_KEY`]: "secret",
});
const BUCKETS = { ...bucket("PAD_BACKUP"), ...bucket("PAD_FILE") };

/** Never the folder of whoever runs this: their sign-in would be in what a failure prints. */
const NOBODY = { XDG_CONFIG_HOME: join(tmpdir(), "pad-settings-nobody") };

const client = (provider: ConfigProvider.ConfigProvider) =>
  Effect.gen(function* () {
    const { path: _, ...config } = yield* ClientConfig;
    return {
      ...config,
      author: yield* Author,
      model: yield* givenModel,
      api: yield* releasesApi,
      off: yield* updateCheckOff,
    };
  }).pipe(Effect.provide(ClientConfig.layer), Effect.provide(ConfigProvider.layer(provider)));

const serverAsks = () => asked((provider) => ServerConfig.parse(provider), BUCKETS);
const padAsks = () => asked(client, NOBODY);

describe("the list of settings", () => {
  test("has every variable the code reads, and none that nothing reads", async () => {
    const found = new Map<string, string>();
    for (const file of CODE) for (const name of namesIn(file, text(file))) found.set(name, file);
    for (const name of [...(await serverAsks()), ...(await padAsks())])
      found.set(name, "src/config/");

    const missing = [...found].filter(([name]) => !(name in SETTINGS) && !(name in NOT_SETTINGS));
    expect(missing, "add it to src/config/settings.ts").toEqual([]);
    const unread = LISTED.map(([name]) => name).filter(
      (name) => !found.has(name) && !(name in BY_PACKAGES),
    );
    expect(unread, "nothing reads it: take it off the list").toEqual([]);
  });

  test("says of each setting whether the server and pad read it", async () => {
    const [server, pad] = [await serverAsks(), await padAsks()];
    for (const [name, { part, readBy }] of LISTED)
      if (part === "server" || part === "bucket" || part === "clients")
        expect([name, readBy.includes("server"), readBy.includes("pad")]).toEqual([
          name,
          server.includes(name),
          pad.includes(name),
        ]);
  });

  test("a name is seen however the code reaches it", () => {
    for (const [source, names] of [
      ['process.env["PAD_X"]', ["PAD_X"]],
      ["const { SHOT } = process.env", ["SHOT"]],
      ['(env: Env) => env["CHROME"]', ["CHROME"]],
      ['Config.String("SCRATCHPAD_X")', ["SCRATCHPAD_X"]],
      ["Bun.env.LANG", ["LANG"]],
      ['const PAD_HOOK = "pad"', []],
    ] as const)
      expect([source, namesIn("a.ts", source)]).toEqual([source, [...names]]);
    expect(namesIn("a.sh", 'echo "$PAD_X" ${E2E_X:-} $1')).toEqual(["PAD_X", "E2E_X"]);
  });

  test("a secret has no default, and isn't seen where its config is printed", async () => {
    const secrets = LISTED.filter(([, setting]) => setting.secret).map(([name]) => name);
    expect(secrets.filter((name) => "default" in SETTINGS[name])).toEqual([]);
    const set = {
      ...NOBODY,
      ...BUCKETS,
      ...Object.fromEntries(secrets.map((name) => [name, `hidden-${name}`])),
    };
    const provider = ConfigProvider.fromEnvRecord(set);
    const shown = Bun.inspect(
      [
        await Effect.runPromise(ServerConfig.parse(provider)),
        await Effect.runPromise(client(provider)),
      ],
      { depth: 20 },
    );
    expect(shown).toContain("notes");
    expect(shown).not.toContain("hidden-");
  });

  test("the image is built without a secret, which its layers and the host's build log would keep", () => {
    const dockerfile = text("Dockerfile").replace(/\\\n/g, " ");
    const given = (instruction: string) =>
      [...dockerfile.matchAll(new RegExp(`^\\s*${instruction}\\s+(.+)$`, "gim"))].flatMap(
        ([, names]) => names!.trim().split(/\s+/),
      );
    // Railway gives the build a variable of the service only when an ARG names it.
    expect(given("ARG"), "pass it to the server as it runs, not to the build").toEqual([
      "RAILWAY_GIT_COMMIT_SHA",
      "PAD_COMMIT",
    ]);
    const set = given("ENV").map((pair) => pair.split("=")[0]!);
    expect(set).toContain("PAD_DB");
    expect(
      set.filter(
        (name) => !(name in SETTINGS) || (SETTINGS[name as SettingName] as Setting).secret,
      ),
    ).toEqual([]);
  });

  test("a default is what the program does without the setting", async () => {
    const home = (value: string) => value.replace(/^~/, homedir());
    const server = (set: Record<string, string>) =>
      Effect.runPromise(ServerConfig.parse(ConfigProvider.fromEnvRecord({ ...BUCKETS, ...set })));
    const pad = (set: Record<string, string>) =>
      Effect.runPromise(client(ConfigProvider.fromEnvRecord({ ...NOBODY, ...set })));
    const [servers, pads] = [await server({}), await pad({})];
    for (const [name, setting] of LISTED) {
      if (setting.default === undefined) continue;
      const set = { [name]: home(setting.default) };
      if (name === "XDG_CONFIG_HOME") {
        const path = (env: Record<string, string>) =>
          Effect.runPromise(configFile("x").parse(ConfigProvider.fromEnvRecord(env)));
        expect(await path(set)).toBe(await path({}));
        continue;
      }
      if (setting.readBy.includes("server"))
        expect([name, Bun.inspect(await server(set), { depth: 20 })]).toEqual([
          name,
          Bun.inspect(servers, { depth: 20 }),
        ]);
      if (setting.readBy.includes("pad"))
        expect([name, Bun.inspect(await pad(set), { depth: 20 })]).toEqual([
          name,
          Bun.inspect(pads, { depth: 20 }),
        ]);
      // It deploys as it loads, so it can only be read.
      if (setting.part === "deploy")
        expect(text(".infra/alchemy.run.ts")).toContain(`"${name}") ?? "${setting.default}"`);
    }
  });
});

/** Where `src/` reads the environment by itself, and why it isn't a setting of ours. */
const ELSEWHERE: Record<string, string[]> = {
  // Bun's bundler puts its value in the PWA, which has no environment.
  "src/app/server/pages.ts": ["NODE_ENV"],
  "src/app/ui/app.tsx": ["NODE_ENV"],
  "src/app/ui/main.tsx": ["NODE_ENV"],
  // The person's editor, which every program of the terminal asks for this way.
  "src/cli/commands/notes.ts": ["VISUAL", "EDITOR"],
  // Only named, in what it says to run when two settings disagree.
  "src/client/client.ts": ["PAD_AGENT", "PAD_TOKEN_FILE"],
  // Passed on as it is, so that a program starts on Windows.
  "src/modules/files/server/images/image-process.ts": ["SystemRoot"],
};

test("the server and pad read their settings in src/config/ alone", () => {
  const reading = CODE.filter(
    (file) => file.startsWith("src/") && !file.startsWith("src/config/"),
  ).flatMap((file) => {
    const names = namesIn(file, text(file));
    return names.length ? [[file, names] as const] : [];
  });
  expect(Object.fromEntries(reading)).toEqual(ELSEWHERE);
});

test("the settings page and .env.example say what the list says", () => {
  for (const [file, content] of Object.entries(settingsFiles()))
    expect(text(file), `${file}: run \`bun run build:settings\``).toBe(content);
});
