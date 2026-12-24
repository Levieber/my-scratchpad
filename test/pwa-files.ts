// Where the PWA's own code is: each module's ui/ folder, and app/'s and shared/'s. Tests that read
// all of it take it from here, so none is left searching a folder nothing is in.
import { join } from "node:path";

import { Glob } from "bun";

const ROOT = join(import.meta.dir, "..");

export const PWA_GLOBS = ["src/modules/*/ui/**/*.{ts,tsx}", "src/{app,shared}/ui/**/*.{ts,tsx}"];

/** Every .ts and .tsx file of the PWA, by its path from the repository's root. */
export function pwaFiles(): string[] {
  const perGlob = PWA_GLOBS.map((glob) => [...new Glob(glob).scanSync({ cwd: ROOT })]);
  if (perGlob.some((files) => files.length < 50))
    throw new Error("the PWA's files moved: update PWA_GLOBS");
  return perGlob.flat().toSorted();
}
