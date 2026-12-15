---
name: architecture
description: How my-scratchpad is structured and the API-first rule. Use before adding an endpoint, a CLI command, an MCP tool or a PWA feature; when touching anything in src/server/ (routes, storage, migrations), src/shared/domain.ts or src/shared/errors.ts; when writing Effect code here; when changing lint config; or when test/architecture.test.ts fails.
---

# Architecture

Read `docs/architecture.md` (layout, boundaries, adding a capability, errors, storage and migrations, the PWA's state, note bodies, tooling) and `docs/effect.md` before changing the area. `test/architecture.test.ts` says why when a boundary breaks. For Effect idioms read `repos/effect/` (`LLMS.md`, `ai-docs/`), not the web. A screen's look and layout are the `design` skill's; a migration is also a risky change (`risky-change`).
