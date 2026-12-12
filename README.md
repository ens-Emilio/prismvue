# PrismVue - Vue Browser IDE

A StackBlitz/CodeSandbox-style browser IDE focused exclusively on the Vue ecosystem. Create, edit, test, and share Vue projects instantly in the browser with real HMR, Vitest integration, and bundle analysis.

## Architecture

```
prismvue/
├── apps/
│   ├── platform/          # Nuxt 3 - Landing, templates, auth, billing, SEO
│   └── playground/        # Vue 3 SPA - The IDE (/play/:id, /embed/:id)
├── packages/
│   ├── shared/            # Shared types, Zod schemas, utilities
│   ├── vfs/               # Virtual File System (IndexedDB + Dexie)
│   ├── editor-core/       # CodeMirror 6 editor + Vue composable
│   ├── vite-worker/       # In-browser Vite + Rolldown compilation
│   ├── vitest-worker/     # Vitest Browser Mode runner
│   ├── collab/            # Yjs CRDT real-time collaboration
│   └── embed-sdk/         # npm package for embedding playgrounds
```

## Tech Stack

- **Platform**: Nuxt 3 (SSR/SSG), Prisma + PostgreSQL, Auth.js
- **Playground**: Vue 3, Pinia, Vue Router, CodeMirror 6, Vite, Rolldown (WASM)
- **Real-time**: Yjs + y-websocket (PartyKit)
- **Testing**: Vitest Browser Mode
- **Storage**: IndexedDB (Dexie), File System Access API, Cloudflare R2/S3

## Getting Started

```bash
# Install dependencies
pnpm install

# Set up database
cp apps/platform/.env.example apps/platform/.env
# Edit DATABASE_URL, AUTH_SECRET, GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET

# Push database schema
pnpm db:push

# Start development servers
pnpm dev          # Platform (Nuxt) on :3000
pnpm dev:playground  # Playground (Vite) on :5173
```

## Project Structure

### Phase 1: Core Engine & MVP (Weeks 1-4)
- [x] Monorepo setup with pnpm
- [x] Platform (Nuxt) + Playground (Vue SPA) structure
- [x] Shared types and Zod schemas
- [x] Virtual File System with IndexedDB persistence
- [x] CodeMirror 6 editor with Vue language support
- [x] Vite worker for in-browser SFC compilation
- [x] Pinia stores for file system, editor, runtime, collaboration
- [x] Playground UI with file tree, editor, panels (terminal, problems, tests, build)
- [x] Basic project load/save/share flow
- [x] Service Worker for preview iframe
- [x] HMR implementation (worker-based)
- [x] Project templates gallery

### Phase 2: IDE Power & Advanced Tools (Weeks 5-8)
- [ ] Rolldown WASM integration for production builds
- [ ] Vitest Browser Mode in isolated iframe
- [ ] File System Access API (local folder sync)
- [ ] Complete Pinia state (multi-tabs, terminal, diagnostics)
- [ ] Dependency installation UI

### Phase 3: Content, SEO & Collaboration (Weeks 9-12)
- [ ] Nuxt templates portal with SSR + dynamic OG images
- [ ] VitePress integration for interactive tutorials
- [ ] Yjs CRDT real-time collaboration with cursors
- [ ] PartyKit/WebSocket server deployment

### Phase 4: Monetization & Scale (Weeks 13-16)
- [ ] Stripe integration (Pro/Team plans)
- [ ] Private projects + team organizations
- [ ] Embed SDK (`@prismvue/embed-sdk`) for LMS/docs
- [ ] Optimized `/embed/:id` bundle

## Key Features

| Feature | Description |
|---------|-------------|
| **Instant Startup** | Zero-config, runs in browser |
| **Real HMR** | Vite-powered, preserves component state |
| **Vitest Integration** | Browser mode, real DOM, component testing |
| **Bundle Analyzer** | Rolldown production builds with tree-shaking |
| **Real-time Collab** | Yjs CRDT, cursors, selections, presence |
| **File System Access** | Sync with local folders, offline-first |
| **Embed SDK** | iframe embed with postMessage API |

## Embedding

```html
<iframe 
  src="https://prismvue.dev/embed/PROJECT_ID?theme=dark&view=split&autorun=tests"
  width="100%" 
  height="600px"
  sandbox="allow-scripts allow-same-origin allow-forms allow-modals">
</iframe>
```

```javascript
// With SDK for LMS integration
import { mountEmbed } from '@prismvue/embed-sdk';

const sdk = await mountEmbed('PROJECT_ID', container, { theme: 'dark' });

sdk.on('onTestComplete', (result) => {
  if (result.passed === result.total) {
    unlockNextLesson();
  }
});
```

## Licensing (Open Core)

PrismVue uses an **Open Core** model:

- **Open Source Core ([LICENSE](./LICENSE) — MIT):** `apps/playground` and all core packages (`packages/ui`, `packages/shared`, `packages/vfs`, `packages/editor-core`, `packages/vite-worker`, `packages/vitest-worker`, `packages/collab`, `packages/embed-sdk`, `packages/partykit-server`).
- **Commercial / Managed Cloud ([LICENSE-COMMERCIAL.md](./LICENSE-COMMERCIAL.md)):** Private cloud workspaces, organization starter templates, watermark-free `@prismvue/embed-sdk` domain authorization, GitHub bidirectional sync, SSO/RBAC, and dedicated PartyKit clusters (`apps/platform`, `apps/backend`).
