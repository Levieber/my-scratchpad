import { defineConfig } from "oxfmt";

export default defineConfig({
  sortImports: true,
  // Vendored upstream source (read-only reference), formatted by its own project.
  // CHANGELOG.md and the manifest are written by release-please (the manifest compact, on one line),
  // which the release pull request must not fight.
  ignorePatterns: ["repos/**", "CHANGELOG.md", ".release-please-manifest.json"],
});
