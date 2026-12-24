// What `bun run build:raycast` puts in the copy the Store takes. The export itself installs from
// npm and builds, which CI's raycast job runs.
import { describe, expect, test } from "bun:test";

import { dependenciesOf, importsOf, placeOf, reached } from "@scripts/raycast-store";

test("an import counts in every form a module here writes it, and a string that reads like one doesn't", () => {
  const source = `
import "./styles";
import type { Note } from "@/shared/domain";
import {
  first,
  type Second,
} from "@/shared/several";
export { third } from "./third";
export const words = "from here";
const text = 'import { no } from "nowhere";';
`;
  expect(importsOf(source)).toEqual(["./styles", "@/shared/domain", "@/shared/several", "./third"]);
});

describe("the copy", () => {
  test("holds the commands, the widget and what they share, and nothing of the server or the other clients", async () => {
    const places = (await reached()).files.map(placeOf);
    expect(places).toContain("src/search-notes.tsx");
    expect(places).toContain("src/widgets/notes.tsx");
    expect(places).toContain("src/scratchpad/client/oauth.ts");
    const shared = places.filter((place) => place.startsWith("src/scratchpad/"));
    expect(
      shared.filter((place) => !/^src\/scratchpad\/(shared\/|client\/oauth\.ts$)/.test(place)),
    ).toEqual([]);
    expect(places.filter((place) => place.startsWith(".."))).toEqual([]);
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
