import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@prismvue/shared': path.resolve(rootDir, 'packages/shared/src/index.ts'),
      '@prismvue/ui': path.resolve(rootDir, 'packages/ui/src/index.ts'),
      '@prismvue/vfs': path.resolve(rootDir, 'packages/vfs/src/index.ts'),
      '@prismvue/editor-core': path.resolve(rootDir, 'packages/editor-core/src/index.ts'),
      '@prismvue/vite-worker': path.resolve(rootDir, 'packages/vite-worker/src/index.ts'),
      '@prismvue/vitest-worker': path.resolve(rootDir, 'packages/vitest-worker/src/index.ts'),
      '@prismvue/collab': path.resolve(rootDir, 'packages/collab/src/index.ts'),
      '@prismvue/embed-sdk': path.resolve(rootDir, 'packages/embed-sdk/src/index.ts'),
    },
  },
  test: {
    include: ['packages/*/src/**/*.test.ts', 'apps/*/src/**/*.test.ts'],
    exclude: ['**/node_modules/**', '**/dist/**'],
    environment: 'node',
    globals: false,
    passWithNoTests: false,
    reporters: ['default'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      exclude: ['**/node_modules/**', '**/dist/**', '**/*.test.ts'],
    },
  },
});
