# PrismVue — Open Core Browser IDE for Vue 3

A browser-native Vue 3 IDE powered by WebAssembly, Vite, Rolldown, Vitest Browser Mode, and Yjs CRDT real-time collaboration. Create, edit, compile, test, inspect, and embed Vue 3 projects directly in the browser with zero local setup.

> **Version:** `0.1.1` · **Architecture:** Open Core (`apps/playground` + `packages/*`)  
> Commercial SaaS features (cloud persistence, Stripe billing, org RBAC/SSO, and watermark-free embed domain authorization) live in `ens-Emilio/prismvue-cloud`.

---

## Monorepo Structure

```text
prismvue/
├── apps/
│   └── playground/        # Vue 3 SPA — Browser IDE (/play/:id, /embed/:id)
├── packages/
│   ├── shared/            # Shared types, Zod schemas, diagnostics & settings
│   ├── ui/                # Design system primitives, themes, icons & i18n
│   ├── vfs/               # Virtual File System (IndexedDB, FS Access API, snapshots)
│   ├── editor-core/       # CodeMirror 6 + Volar/TS worker completions & navigation
│   ├── vite-worker/       # In-browser Vite + Rolldown WASM bundler, HMR & preprocessors
│   ├── vitest-worker/     # Vitest Browser Mode runner, coverage, ESLint & console
│   ├── collab/            # Yjs CRDT real-time collaboration, presence & review
│   ├── partykit-server/   # Real-time WebSocket relay & room security
│   └── embed-sdk/         # Zero-dependency SDK for embedding PrismVue playgrounds
├── e2e/                   # End-to-end tests
├── ARCHITECTURE.md        # System architecture overview
└── CONTRIBUTING.md        # Contribution guidelines
```

---

## Tech Stack

- **Playground IDE**: Vue 3, Pinia, Vue Router, CodeMirror 6, Volar / TypeScript Language Service
- **Bundler & HMR**: Vite Worker, Rolldown WASM, Tailwind CSS / UnoCSS / SCSS / PostCSS
- **Testing & Quality**: Vitest Browser Mode, `@vue/test-utils`, ESLint (`eslint-plugin-vue`), `vue-tsc`
- **Collaboration**: Yjs CRDT + PartyKit WebSocket Server
- **Storage**: IndexedDB (Dexie), File System Access API, `.zip` / GitHub / Gist import & export

---

## Getting Started

```bash
# Install dependencies
pnpm install

# Start the Playground IDE
pnpm dev

# Run unit & integration tests
pnpm test

# Build all packages and the Playground app
pnpm build
```

---

## Key Capabilities (v0.1.1)

- **Editor Core**: Full TypeScript/Volar worker support, Vue directive & prop autocomplete, Go to Definition, Rename Symbol, Prettier formatting, multi-cursor, split editor, diff viewer, Emmet, and Vim/Emacs keymaps.
- **VFS & Local Sync**: Bidirectional File System Access API sync, IndexedDB snapshots (Time Machine), GitHub/Gist/`.zip` import & export, Quick Open (`Ctrl/Cmd+P`), and binary asset preview.
- **In-Browser Bundler**: Rolldown WASM production builds, interactive bundle treemap, Tailwind/UnoCSS/SCSS support, npm dependency manager, Vue version picker, and granular HMR.
- **Preview & DevTools**: Responsive viewport presets, Pop-out window, live Vue component/Pinia/Router inspector, element picker, network/storage inspector, and screenshot/WebM capture.
- **Testing & Terminal**: Vitest Browser Mode with inline gutter runners, code coverage, ESLint worker, structured Console REPL, virtual shell (`pnpm add/test/build`), and Command Palette.
- **Collaboration & Embed SDK**: Yjs CRDT multi-user editing, cursors, presence, review comments, and `@prismvue/embed-sdk` for interactive documentation and LMS platforms.

---

## Embedding

```html
<iframe
  src="https://prismvue.dev/embed/PROJECT_ID?theme=dark&view=split&autorun=tests"
  width="100%"
  height="500"
  frameborder="0"
  allow="clipboard-write"
></iframe>
```

See [packages/embed-sdk/README.md](./packages/embed-sdk/README.md) for the JavaScript/Vue/React SDK API.

## License

MIT — see [LICENSE](./LICENSE) if present or repository license metadata.
