import { defineConfig } from "oxfmt";

export default defineConfig({
  sortImports: true,
  // Vendored upstream source (read-only reference), formatted by its own project.
  // CHANGELOG.md is written by release-please, which the release pull request must not fight.
  ignorePatterns: ["repos/**", "CHANGELOG.md"],
});
