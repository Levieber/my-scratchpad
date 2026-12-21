import type { KnipConfig } from "knip";

const knipConfig = {
  // Entries knip can't find from package.json scripts: the PWA (reached through an HTML import:
  // its script and its stylesheet), the service worker (registered by URL), the MCP server over
  // HTTP and the services entry (built by scripts/build.ts and started by scripts/start.sh or the
  // Dockerfile). src/server.ts and the agents' setup are found from `bun run dev` and `bun run
  // setup`.
  workspaces: {
    ".": {
      entry: ["src/web/main.tsx", "src/web/index.css", "public/sw.js", "src/services.ts"],
    },
    // Raycast runs each command and the widget by its name in the extension's package.json.
    // A project of its own, with its own lockfile.
    "integrations/apps/raycast": { entry: ["src/*.{ts,tsx}", "src/widgets/*.tsx"] },
  },
  // A module's own vocabulary is exported for readers; only what nothing at all uses is dead.
  ignoreExportsUsedInFile: true,
  // .infra is a separate mini-project with its own manifest and lockfile for Alchemy IaC.
  // repos/ is vendored upstream source, kept for reference and never imported.
  ignore: [".infra/**", "repos/**"],
  // shadcn components are copied whole from its registry (`bunx shadcn add`): the parts this app
  // doesn't use yet stay, so updating one is a re-add rather than a merge.
  ignoreIssues: { "src/web/components/ui/**": ["exports"] },
  // oxlint detects tsrs at runtime for type-aware rules and the type check; knip's oxlint plugin still looks for oxlint-tsgolint.
  ignoreDependencies: ["tsrs"],
  // Not npm packages: mise.toml pins them.
  ignoreBinaries: ["actionlint", "hadolint", "shellcheck", "zizmor"],
} satisfies KnipConfig;

export default knipConfig;
