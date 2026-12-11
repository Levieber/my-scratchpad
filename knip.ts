import type { KnipConfig } from "knip";

const knipConfig = {
  // Entries knip can't find from package.json scripts: the PWA (reached through an HTML import:
  // its script and its stylesheet), the service worker (registered by URL), the MCP server over
  // HTTP and the services entry (built by scripts/build.ts and started by scripts/start.sh or the
  // Dockerfile). src/server.ts and the agents' installer are found from `bun run dev` and `bun run
  // setup`.
  entry: [
    "src/web/main.tsx",
    "src/web/index.css",
    "public/sw.js",
    "src/mcp-http.ts",
    "src/services.ts",
  ],
  // A module's own vocabulary is exported for readers; only what nothing at all uses is dead.
  ignoreExportsUsedInFile: true,
  // .railway is a separate mini-project with its own manifest, read by the Railway CLI.
  // repos/ is vendored upstream source, kept for reference and never imported.
  ignore: [".railway/**", "repos/**"],
  // shadcn components are copied whole from its registry (`bunx shadcn add`): the parts this app
  // doesn't use yet stay, so updating one is a re-add rather than a merge.
  ignoreIssues: { "src/web/components/ui/**": ["exports"] },
  // oxlint detects tsrs at runtime for type-aware rules and the type check; knip's oxlint plugin still looks for oxlint-tsgolint.
  ignoreDependencies: ["tsrs"],
  // Not npm packages: mise.toml pins them.
  ignoreBinaries: ["actionlint", "hadolint", "shellcheck", "zizmor"],
} satisfies KnipConfig;

export default knipConfig;
