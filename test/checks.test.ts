import { expect, test } from "bun:test";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");

// The formatter and the linter write the same files: at once, one reads what the other has half
// written, and reports an error that isn't there.
test("lint:fix runs one tool at a time, all of them, the formatter last", async () => {
  const { scripts } = await Bun.file(join(ROOT, "package.json")).json();
  expect(Object.keys(scripts).filter((name) => name.startsWith("lint:fix:"))).toEqual([
    "lint:fix:quality",
    "lint:fix:styles",
  ]);
  expect(scripts["lint:fix"]).toBe('bun run --sequential --no-exit-on-error "lint:fix:*"');
});

test("the linter checks the types too: nothing else would", async () => {
  const config = await Bun.file(join(ROOT, ".oxlintrc.json")).json();
  expect(config.options).toMatchObject({ typeAware: true, typeCheck: true, maxWarnings: 0 });
});
