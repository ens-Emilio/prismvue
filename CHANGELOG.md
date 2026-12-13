# Changelog — PrismVue (Open Core)

## [0.1.1] — 2026-12-12

### Added
- Completed all **250 Open Core IDE features (F001–F250)** across 10 phases:
  - **Editor Core (`packages/editor-core`)**: Volar/TS worker language service, Vue directive/prop/slot autocomplete, Go to Definition, Find References, Rename Symbol, Quick Fixes, Prettier, multi-cursor, split editor, diff viewer, Emmet, and Vim/Emacs keymaps.
  - **VFS & Persistence (`packages/vfs`)**: Bidirectional File System Access API sync, IndexedDB Time Machine snapshots, `.zip`/GitHub/Gist import & export, binary assets, Quick Open, and multi-workspace switcher.
  - **Bundler & HMR (`packages/vite-worker`)**: Rolldown WASM production builds, tree-shaking & treemap analyzer, SCSS/PostCSS/Tailwind/UnoCSS, npm package manager, Vue version switcher, and granular HMR.
  - **Preview & DevTools (`apps/playground`)**: Responsive viewports, pop-out preview, live component/Pinia/Router inspector, element picker, API mocks, throttling, screenshot/WebM capture, and a11y audit.
  - **Testing & Diagnostics (`packages/vitest-worker`)**: Vitest Browser Mode, coverage gutter, ESLint worker, structured Console REPL, circular dependency & dead-code detection.
  - **Terminal & Workflows**: Virtual shell (`pnpm` & `prism` CLI commands), Command Palette, keybindings editor, SFC/Store/Composable generators, and Options-to-Setup migration.
  - **Collaboration & Embed SDK (`packages/collab`, `packages/partykit-server`, `packages/embed-sdk`)**: Yjs CRDT, cursors, presence, review comments, room permissions, and `@prismvue/embed-sdk`.
  - **UI/UX & Infra (`packages/ui`, `packages/shared`)**: Design system primitives, themes, i18n, WCAG 2.1 AA accessibility, and automated Vitest + Playwright test suites.
- Added `ARCHITECTURE.md`, `CONTRIBUTING.md`, `ROADMAP.md`, and CI workflows.

### Changed
- Sanitized repository documentation and bumped workspace version to `0.1.1`.
