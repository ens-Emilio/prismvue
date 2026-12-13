# PrismVue Architecture

PrismVue is a modular, Open Core, browser-native Vue 3 IDE monorepo managed with `pnpm` workspaces. All core compilation, bundling, testing, virtual file persistence, and real-time collaboration run directly in the browser with zero backend requirement for the MIT OSS core.

## High-Level System Overview

```mermaid
flowchart TB
  subgraph Host["Browser Main Thread"]
    Playground["apps/playground (Vue 3 + Pinia)"]
    UI["@prismvue/ui (Design System)"]
    Editor["@prismvue/editor-core (CodeMirror 6)"]
    VFS["@prismvue/vfs (IndexedDB / FS Access)"]
    Collab["@prismvue/collab (Yjs CRDT)"]
    Shared["@prismvue/shared (Schemas, Flags, Plugins, Diagnostics)"]
  end

  subgraph Workers["Isolated Execution Contexts"]
    ViteWorker["@prismvue/vite-worker (SFC Compiler + HMR + Rollup/Rolldown)"]
    VitestWorker["@prismvue/vitest-worker (Vitest Browser Runner)"]
    Preview["Preview Iframe + Service Worker"]
  end

  subgraph External["External Integrations"]
    EmbedSDK["@prismvue/embed-sdk (postMessage API)"]
    PartyKit["@prismvue/partykit-server (Yjs WebSocket Relay)"]
  end

  Playground --> UI
  Playground --> Editor
  Playground --> VFS
  Playground --> Collab
  Playground --> Shared

  VFS --> ViteWorker
  VFS --> VitestWorker
  ViteWorker --> Preview
  Collab <--> PartyKit
  EmbedSDK <--> Playground
```

## Monorepo Package Responsibilities

| Package / App | Role | Key Dependencies |
| --- | --- | --- |
| `apps/playground` | Main Vue 3 IDE SPA (`/play/:id`, `/embed/:id`) with file explorer, multi-tab editor, preview, terminal, tests, and bundle analyzer | Vue 3, Pinia, Vue Router, Vite |
| `@prismvue/shared` | Single source of truth for versioned Zod contracts (`SCHEMA_VERSION = '2.0.0'`), unified Open Core vs Cloud feature flags, `PluginRegistry`, `.prismvue/settings.json` parser, minimal repro generator, `PerformanceMonitor`, and opt-in `LocalTelemetryCollector` | `zod` |
| `@prismvue/ui` | Reusable accessible UI components and semantic CSS design tokens | Vue 3 |
| `@prismvue/vfs` | In-browser Virtual File System with IndexedDB persistence (Dexie), File System Access API sync, and file change events | Dexie, `@prismvue/shared` |
| `@prismvue/editor-core` | CodeMirror 6 wrapper with Vue SFC, TypeScript, CSS, and HTML highlighting, diagnostics, and keymaps | CodeMirror 6, `@prismvue/shared` |
| `@prismvue/vite-worker` | Web Worker compiling `.vue` SFCs via `@vue/compiler-sfc`, orchestrating HMR updates, and running Rollup/Rolldown production builds with bundle/treemap metrics | `@vue/compiler-sfc`, `@rollup/browser`, `@prismvue/vfs`, `@prismvue/shared` |
| `@prismvue/vitest-worker` | Browser-mode test execution worker reporting suite results, coverage, and snapshot summaries | `@prismvue/shared` |
| `@prismvue/collab` | Real-time multi-cursor editing and presence using Yjs CRDT documents | Yjs, `y-websocket`, `@prismvue/shared` |
| `@prismvue/embed-sdk` | Lightweight host-side SDK for mounting `/embed/:id` iframes with typed `EmbedConfig`, `EmbedEvent`, and `EmbedCommand` postMessage protocols | `@prismvue/shared` |
| `@prismvue/partykit-server` | Stateless WebSocket relay for Yjs collaboration rooms | PartyKit / y-partykit |

## Core Data Flows

### 1. Edit -> Compile -> HMR Preview
1. The user edits a `.vue` or `.ts` file in `@prismvue/editor-core`.
2. `@prismvue/vfs` persists the file to IndexedDB and emits a `FileSystemEvent`.
3. `@prismvue/vite-worker` receives a `WorkerMessage` (`compile` / `hmr`), compiles the SFC with `@vue/compiler-sfc`, and returns transformed ESM + CSS modules plus any `Diagnostic[]`.
4. The preview iframe applies the HMR update without full reload, while `PerformanceMonitor` records compile duration and HMR latency.

### 2. Workspace Settings & Plugin Extensibility
- Per-workspace preferences live in `.prismvue/settings.json` and are parsed/merged via `parseWorkspaceSettings` / `mergeWorkspaceSettings` in `@prismvue/shared`.
- Third-party or built-in extensions implement `PrismPlugin` and register panels, commands, themes, and lifecycle hooks (`onProjectLoad`, `onFileSave`, `onCompile`, `onBuild`, `onTestComplete`) through `PluginRegistry`, with automatic disposal on deactivation and error isolation.

### 3. Open Core Capability Model
PrismVue separates MIT Open Core features from Managed Cloud / Enterprise features using `resolveCapabilities(tier)` and `isFeatureEnabled(capabilities, flag)` in `packages/shared/src/capabilities.ts`.
- **Open Core (`oss`)**: Local IndexedDB, File System Access sync, Plugin API, Performance Monitor, Local Telemetry, Minimal Repro Generator, Vitest Browser Mode, Rolldown builds, and up to 3 local/self-hosted Yjs peers.
- **Managed Cloud (`free`, `pro`, `team`, `enterprise`)**: Cloud project hosting, private workspaces, private templates, watermark-free embeds with custom domain allowlists, GitHub bidirectional sync, and SSO/RBAC.

### 4. Versioning & Publishing
- Public packages (`@prismvue/shared`, `@prismvue/ui`, `@prismvue/embed-sdk`) are linked and versioned via Changesets (`.changeset/config.json`).
- Shared contracts carry `SCHEMA_VERSION = '2.0.0'` so stored projects, embed postMessages, repro payloads, and exported telemetry reports can evolve safely.
- Continuous integration (`.github/workflows/ci.yml`) enforces `lint`, `typecheck`, `test` (`vitest.config.ts`), and `build:all` on every push and pull request.
