# Contributing to PrismVue

Thank you for contributing to **PrismVue** — the open-source, browser-based Vue 3 IDE, Vite + Rolldown worker, Vitest Browser Mode runner, and Embed SDK.

## Prerequisites

- **Node.js** `>= 20.0.0`
- **pnpm** `9.x` (`corepack enable && corepack prepare pnpm@9.0.0 --activate`)
- A modern Chromium-based or Firefox browser (for testing the Playground SPA and Service Worker preview)

## Local Setup

```bash
# 1. Clone the repository and enter the workspace
cd prismvue

# 2. Install all workspace dependencies
pnpm install

# 3. Build shared packages
pnpm --filter=@prismvue/shared build

# 4. Run the Playground IDE in development mode
pnpm dev
```

## Workspace Commands

| Command | Description |
| --- | --- |
| `pnpm dev` | Starts `apps/playground` Vite dev server |
| `pnpm build` | Builds `apps/playground` for production |
| `pnpm build:all` | Builds every package and app across the monorepo |
| `pnpm test` | Runs Vitest unit tests (`packages/*/src/**/*.test.ts` and `apps/*/src/**/*.test.ts`) |
| `pnpm lint` | Runs ESLint across `.ts` and `.vue` files |
| `pnpm exec tsc --noEmit` | Runs workspace-wide TypeScript typechecking |
| `node scripts/benchmark.mjs` | Runs the Vue SFC compilation and HMR latency benchmark |

## Repository Layout

- `apps/playground` — Vue 3 IDE SPA (`/play/:id`, `/embed/:id`)
- `packages/shared` — Versioned Zod schemas (`SCHEMA_VERSION = '2.0.0'`), unified capability/feature flags, plugin API, `.prismvue/settings.json` utilities, minimal reproduction generator, performance monitor, and opt-in local telemetry
- `packages/ui` — Shared Vue 3 UI primitives and design tokens (`@prismvue/ui`)
- `packages/vfs` — Virtual File System backed by IndexedDB (Dexie) and File System Access API
- `packages/editor-core` — CodeMirror 6 integration with Vue/TypeScript language support
- `packages/vite-worker` — In-browser Vue SFC compiler, HMR coordinator, and Rolldown/Rollup production bundler
- `packages/vitest-worker` — In-browser Vitest test runner
- `packages/collab` — Yjs CRDT real-time collaboration client
- `packages/embed-sdk` — Public iframe/postMessage SDK for embedding PrismVue playgrounds
- `packages/partykit-server` — WebSocket sync server for Yjs collaboration rooms

## Coding Conventions

1. **Strict TypeScript**: All packages use `"strict": true` and `"noUncheckedIndexedAccess": true`. Avoid `any` unless bridging untyped third-party APIs.
2. **Contract-First Schemas**: Any data structure shared across workers, stores, or the Embed SDK must be defined as a Zod schema in `@prismvue/shared` (`packages/shared/src/schemas.ts`).
3. **Open Core Separation**: Do not hardcode billing or subscription checks in OSS packages. Always gate commercial capabilities through `resolveCapabilities()` and `isFeatureEnabled(capabilities, flag)` from `@prismvue/shared`.
4. **No Network Telemetry by Default**: Diagnostics and telemetry in OSS must remain local and opt-in (`LocalTelemetryCollector`).
5. **Testing**: Every new utility, schema, store, or worker feature should include unit tests colocated in `src/__tests__/*.test.ts` or `src/**/*.test.ts`.

## Pull Request & Release Workflow

1. Fork or create a feature branch from `main` (e.g., `feat/embed-tutorial-mode`, `fix/hmr-css-update`).
2. Keep commits focused and descriptive (Conventional Commits: `feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`).
3. Before opening a PR, verify locally:
   ```bash
   pnpm lint
   pnpm exec tsc --noEmit
   pnpm test
   pnpm build:all
   ```
4. If your change affects a publishable package (`@prismvue/shared`, `@prismvue/ui`, or `@prismvue/embed-sdk`), add a changeset entry (configured in `.changeset/config.json`) describing the semver bump and user-facing changelog note.
5. Open a pull request against `main` with a clear summary, linked issue (if applicable), and reproduction/test notes.

## Reporting Bugs

When filing a bug report, use the Minimal Reproduction Generator (`generateMinimalRepro` / `formatReproMarkdown` in `@prismvue/shared`) to attach Vue/Vite versions and a compact `#repro=...` playground link.
