// What `bun run build:raycast` puts in the copy the Store takes. The export itself installs from
// npm and builds, which CI's raycast job runs.
import { describe, expect, test } from "bun:test";

import { dependenciesOf, placeOf, reached } from "@scripts/raycast-store";
import { reach } from "@scripts/reach";

describe("what a file reaches", () => {
  const files: Record<string, string> = {
    app: `import { greet, type Name } from "./words";\nimport "./setup";\ngreet({ text: "x" } as Name);\n`,
    setup: `import { start } from "./words";\nstart();\n`,
    words: `// What the words are.
import { join } from "node:path";
import { big, small } from "./sizes";
import * as Schema from "effect/Schema";

/** Says it. */
export const greet = (name: Name) => small(name.text);
export const start = () => {};
export const Name = Schema.String;
export type Name = { text: string; big: Unused };
export type Unused = string;
export const shout = (name: Name) => join(big(name.text));
const LOUD: Name = { text: "loud", big: "" };
`,
    sizes: `export const small = (s: string) => s;\nexport const big = (s: string) => ({ small: s });\n`,
    chain: `export { small } from "./sizes";\n`,
    chained: `import { small } from "./chain";\nsmall("x");\n`,
  };
  const from = (...entries: string[]) =>
    reach(
      entries,
      (file) => files[file.replace(".ts", "")]!,
      (specifier) => (specifier.startsWith("./") ? `${specifier.slice(2)}.ts` : undefined),
    );

  test("comes with what it needs in turn, its comments and what a module runs, and without the rest", () => {
    const { modules, packages } = from("app.ts");
    expect(modules.get("app.ts")).toBe(files["app"]);
    expect(modules.get("setup.ts")).toContain("start();");
    const words = modules.get("words.ts")!;
    expect(words).toStartWith("// What the words are.");
    expect(words).toContain("/** Says it. */\nexport const greet");
    expect(words).toContain('import { small } from "./sizes";');
    // The type and the constant of one name, and what the type names.
    expect(words).toMatch(/const Name = [^]*type Name = [^]*type Unused/);
    // Needed by nothing: a function, a constant that only has a kept type, and an import.
    expect(words).not.toMatch(/shout|LOUD|node:path/);
    expect(modules.get("sizes.ts")).not.toContain("big");
    expect([...packages]).toEqual(["effect/Schema"]);
  });

  test("a shared module that passes another's export on is refused, rather than copied without it", () => {
    expect(() => from("chained.ts")).toThrow("chain.ts exports from another module");
  });
});

describe("the copy", () => {
  test("holds the commands, the widget and what they share, and nothing of the server or the other clients", async () => {
    const places = [...(await reached()).modules.keys()].map(placeOf);
    expect(places).toContain("src/search-notes.tsx");
    expect(places).toContain("src/widgets/notes.tsx");
    expect(places).toContain("src/scratchpad/client/oauth.ts");
    const shared = places.filter((place) => place.startsWith("src/scratchpad/"));
    expect(
      shared.filter(
        (place) =>
          !/^src\/scratchpad\/((shared|modules\/[^/]+\/domain)\/|client\/oauth\.ts$)/.test(place),
      ),
    ).toEqual([]);
    expect(places.filter((place) => place.startsWith(".."))).toEqual([]);
    // The app's texts, in every language, are its largest modules: one import of them is easy to miss.
    expect(shared.filter((place) => /i18n\/(en|pt-BR)\//.test(place))).toEqual([]);
  });

  test("declares the packages the shared files bring along, since no other package.json is there", async () => {
    const { packages } = await reached();
    const own = { "@raycast/api": "1.0.0", "@raycast/utils": "2.0.0" };
    const declared = dependenciesOf(packages, own);
    expect(declared).toMatchObject(own);
    expect(Object.keys(declared)).toContain("effect");
    expect(packages.filter((name) => name !== "react" && !(name in declared))).toEqual([]);
    expect(() => dependenciesOf(["left-pad"], own)).toThrow("left-pad");
  });
});
