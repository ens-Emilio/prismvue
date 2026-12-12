<template>
  <div class="build-chunk" role="listitem">
    <div class="chunk-header" @click="expanded = !expanded" role="button" tabindex="0" @keydown.enter="expanded = !expanded" @keydown.space.prevent="expanded = !expanded">
      <svg class="chunk-toggle" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
        <polyline :points="expanded ? '18 15 12 9 6 15' : '6 9 12 15 18 9'"/>
      </svg>
      <span class="chunk-type" :class="chunk.type">{{ chunk.type.toUpperCase() }}</span>
      <span class="chunk-name">{{ chunk.name }}</span>
      <span class="chunk-sizes">
        <span class="size raw">{{ formatSize(chunk.size) }}</span>
        <span class="size gzip">{{ formatSize(chunk.gzipSize) }} gz</span>
        <span class="size brotli">{{ formatSize(chunk.brotliSize) }} br</span>
      </span>
    </div>
    <div class="chunk-details" v-show="expanded">
      <div class="chunk-code" v-if="showCode">
        <pre><code>{{ chunk.code }}</code></pre>
      </div>
      <div class="chunk-modules" v-if="chunk.modules.length > 0">
        <h5 class="modules-title">Modules</h5>
        <ul class="modules-list">
          <li v-for="module in chunk.modules" :key="module.id" class="module-item">
            <span class="module-name">{{ module.id }}</span>
            <span class="module-size">{{ formatSize(module.size) }}</span>
          </li>
        </ul>
      </div>
      <div class="chunk-actions">
        <button class="btn btn-ghost" @click="showCode = !showCode">{{ showCode ? 'Hide' : 'Show' }} Code</button>
        <button class="btn btn-ghost" @click="copyCode" v-if="showCode">Copy Code</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue';

interface Props {
  chunk: {
    name: string;
    type: 'js' | 'css' | 'asset';
    size: number;
    gzipSize: number;
    brotliSize: number;
    code: string;
    modules: Array<{ id: string; size: number }>;
  };
}

const props = defineProps<Props>();
const expanded = ref(true);
const showCode = ref(false);

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)}MB`;
}

function copyCode(): void {
  navigator.clipboard.writeText(props.chunk.code);
}
</script>

<style scoped>
.build-chunk {
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  overflow: hidden;
}

.chunk-header {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.5rem 0.75rem;
  background: var(--color-surface);
  cursor: pointer;
  transition: background var(--transition-fast);
}

.chunk-header:hover {
  background: var(--color-surface-hover);
}

.chunk-toggle {
  width: 14px;
  height: 14px;
  flex-shrink: 0;
  color: var(--color-text-secondary);
  transition: transform var(--transition-fast);
}

.chunk-type {
  font-size: 0.625rem;
  font-weight: 600;
  padding: 0.125rem 0.375rem;
  border-radius: var(--radius-sm);
  text-transform: uppercase;
}

.chunk-type.js { background: #f7df1e; color: #000; }
.chunk-type.css { background: #1572b6; color: white; }
.chunk-type.asset { background: var(--color-text-secondary); color: white; }

.chunk-name {
  flex: 1;
  font-family: var(--font-mono);
  font-size: 0.8125rem;
  color: var(--color-text);
  min-width: 0;
}

.chunk-sizes {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.7rem;
  font-family: var(--font-mono);
  color: var(--color-text-muted);
}

.chunk-details {
  padding: 0.75rem;
  border-top: 1px solid var(--color-border);
  background: var(--color-background);
}

.chunk-code {
  max-height: 300px;
  overflow: auto;
  margin-bottom: 0.75rem;
  background: #0d1117;
  border-radius: var(--radius-sm);
}

.chunk-code pre {
  margin: 0;
  padding: 1rem;
  font-size: 0.7rem;
  line-height: 1.5;
}

.chunk-code code {
  font-family: var(--font-mono);
  color: #e6edf3;
}

.modules-title {
  font-size: 0.7rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--color-text-muted);
  margin-bottom: 0.5rem;
}

.modules-list {
  list-style: none;
  padding: 0;
  margin: 0;
  max-height: 200px;
  overflow: auto;
}

.module-item {
  display: flex;
  justify-content: space-between;
  padding: 0.25rem 0.5rem;
  font-size: 0.7rem;
  font-family: var(--font-mono);
  color: var(--color-text-secondary);
  border-radius: var(--radius-sm);
}

.module-item:hover {
  background: var(--color-surface-hover);
}

.module-size {
  color: var(--color-text-muted);
}

.chunk-actions {
  display: flex;
  gap: 0.5rem;
  margin-top: 0.75rem;
  padding-top: 0.75rem;
  border-top: 1px solid var(--color-border);
}
</style>