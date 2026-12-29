import type { KnipConfig } from "knip";

const knipConfig = {
  // Entries knip can't find from package.json scripts: the PWA (reached through an HTML import:
  // its script and its stylesheet), the service worker (registered by URL), the MCP server over
  // HTTP and the services entry (built by scripts/build.ts and started by scripts/start.sh or the
  // Dockerfile), what the server or a test runs in a process of its own, and the tests
  // (scripts/run-tests.ts runs them). src/server.ts and the agents' setup are found from
  // `bun run dev` and `bun run setup`.
  workspaces: {
    ".": {
      entry: [
        "src/app/ui/main.tsx",
        // Bundled by scripts/prototype-page.ts.
        "src/app/ui/components/dev/prototype-page.tsx",
        "src/shared/ui/styles/index.css",
        "public/sw.js",
        "src/services.ts",
        "src/modules/files/server/images/image-program.ts",
        "test/mistakes-app.tsx",
        // Bundled in the place of Raycast's package by test/e2e/raycast.test.ts.
        "test/e2e/raycast-host.tsx",
        "test/**/*.test.{ts,tsx}",
      ],
    },
    // Raycast runs each command and the widget by its name in the extension's package.json.
    // A project of its own, with its own lockfile.
    "integrations/apps/raycast": {
      entry: ["src/*.{ts,tsx}", "src/widgets/*.tsx"],
      // Loaded by the extension's .oxlintrc.json, where knip doesn't look.
      ignoreDependencies: ["@raycast/eslint-plugin"],
    },
  },
  // A module's own vocabulary is exported for readers; only what nothing at all uses is dead.
  ignoreExportsUsedInFile: true,
  // .infra is a separate mini-project with its own manifest and lockfile for Alchemy IaC.
  // repos/ is vendored upstream source, kept for reference and never imported.
  ignore: [".infra/**", "repos/**"],
  // shadcn components are copied whole from its registry (`bunx shadcn add`): the parts this app
  // doesn't use yet stay, so updating one is a re-add rather than a merge.
  ignoreIssues: { "src/shared/ui/primitives/**": ["exports"] },
  // Not npm packages: mise.toml pins them.
  ignoreBinaries: ["actionlint", "hadolint", "shellcheck", "zizmor"],
} satisfies KnipConfig;

export default knipConfig;
