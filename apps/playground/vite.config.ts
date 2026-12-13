import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';

export default defineConfig({
  plugins: [vue(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@prismvue/ui': path.resolve(__dirname, '../../packages/ui/src'),
      '@prismvue/shared': path.resolve(__dirname, '../../packages/shared/src'),
      '@prismvue/vfs': path.resolve(__dirname, '../../packages/vfs/src'),
      '@prismvue/editor-core': path.resolve(__dirname, '../../packages/editor-core/src'),
      '@prismvue/vite-worker': path.resolve(__dirname, '../../packages/vite-worker/src'),
      '@prismvue/vitest-worker': path.resolve(__dirname, '../../packages/vitest-worker/src'),
      '@prismvue/collab': path.resolve(__dirname, '../../packages/collab/src'),
      '@prismvue/embed-sdk': path.resolve(__dirname, '../../packages/embed-sdk/src'),
    },
  },
  server: {
    port: 5173,
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
  },
  worker: {
    format: 'es',
    plugins: () => [],
  },
  optimizeDeps: {
    include: [
      '@codemirror/state',
      '@codemirror/view',
      '@codemirror/lang-javascript',
      '@codemirror/lang-vue',
      'yjs',
      'y-websocket',
    ],
  },
  build: {
    target: 'esnext',
    minify: 'esbuild',
    sourcemap: true,
    rollupOptions: {
      output: {
        manualChunks: {
          editor: ['@codemirror/state', '@codemirror/view', '@codemirror/lang-javascript', '@codemirror/lang-vue'],
          collab: ['yjs', 'y-websocket'],
          vue: ['vue', 'vue-router', 'pinia'],
        },
      },
    },
  },
});