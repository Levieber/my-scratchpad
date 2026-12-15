---
name: deployment
description: Configuration, environment variables and Railway for my-scratchpad. Use when touching src/config/, .railway/railway.ts, package.json start/build scripts, the Dockerfile, the /data volume, PAD_TOKEN, or anything about deploying or `pad login`.
---

# Deployment

Read `docs/deployment.md` (env vars, Railway, memory, volume, backups in `docs/backups.md`). A change to the deploy is a risky change: load the `risky-change` skill. What the files don't say:

- **Never push `main`**: it deploys.
- **`railway config plan` changes nothing; `railway config apply` changes the live project**: show the user the plan and get their confirmation first.
- **Env vars** are read only in `src/config/` as Effect `Config`; a new one also goes in the doc's table and `.env.example`.
- **Production runs a prebuilt executable**: the server never bundles the PWA, and the running container neither compiles nor carries the source.
- **Memory is measured as Railway bills it** (cgroup `memory.current`), not RSS; that is why the API and MCP server are one process.
- **Secrets** (`PAD_TOKEN`, `PAD_OAUTH_SECRET`) never go in the repo.
