<template>
  <div class="build-panel">
    <div class="panel-header">
      <span class="panel-title">Build</span>
      <div class="panel-actions">
        <button class="btn btn-ghost" @click="$emit('build')" :disabled="isBuilding" aria-label="Build project" title="Build">
          <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path d="M12 2L2 7l10 5 10-5-10-5z"/>
            <path d="M2 17l10 5 10-5"/>
            <path d="M2 12l10 5 10-5"/>
          </svg>
          {{ isBuilding ? 'Building...' : 'Build' }}
        </button>
      </div>
    </div>
    <div class="build-content">
      <div v-if="!result && !isBuilding" class="no-build">
        <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M12 2L2 7l10 5 10-5-10-5z"/>
          <path d="M2 17l10 5 10-5"/>
          <path d="M2 12l10 5 10-5"/>
        </svg>
        <p>No build results</p>
        <button class="btn btn-primary" @click="$emit('build')">Build Project</button>
      </div>
      <div v-else-if="isBuilding" class="building-state">
        <div class="spinner" aria-label="Building project"></div>
        <p>Building project...</p>
      </div>
      <div v-else-if="result" class="build-results">
        <div v-if="result.errors.length > 0" class="build-errors">
          <h4 class="errors-title">
            <svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <circle cx="12" cy="12" r="10"/>
              <line x1="15" y1="9" x2="9" y2="15"/>
              <line x1="9" y1="9" x2="15" y2="15"/>
            </svg>
            {{ result.errors.length }} Error(s)
          </h4>
          <ul class="errors-list">
            <li v-for="(error, index) in result.errors" :key="index" class="error-item">{{ error }}</li>
          </ul>
        </div>
        <div v-if="result.warnings.length > 0" class="build-warnings">
          <h4 class="warnings-title">
            <svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
              <line x1="12" y1="9" x2="12" y2="13"/>
              <line x1="12" y1="17" x2="12.01" y2="17"/>
            </svg>
            {{ result.warnings.length }} Warning(s)
          </h4>
          <ul class="warnings-list">
            <li v-for="(warning, index) in result.warnings" :key="index" class="warning-item">{{ warning }}</li>
          </ul>
        </div>
        <div class="build-summary" v-if="result.chunks.length > 0">
          <h4 class="summary-title">Build Output</h4>
          <div class="summary-stats">
            <div class="stat">
              <span class="stat-value">{{ formatSize(result.totalSize) }}</span>
              <span class="stat-label">Total Size</span>
            </div>
            <div class="stat">
              <span class="stat-value">{{ formatSize(result.totalGzipSize) }}</span>
              <span class="stat-label">Gzip</span>
            </div>
            <div class="stat">
              <span class="stat-value">{{ formatSize(result.totalBrotliSize) }}</span>
              <span class="stat-label">Brotli</span>
            </div>
            <div class="stat">
              <span class="stat-value">{{ formatDuration(result.buildTime) }}</span>
              <span class="stat-label">Time</span>
            </div>
          </div>
          <div class="chunks-list" role="list" aria-label="Build chunks">
            <BuildChunk
              v-for="chunk in result.chunks"
              :key="chunk.name"
              :chunk="chunk"
            />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import BuildChunk from './BuildChunk.vue';

interface Props {
  result: {
    chunks: Array<{
      name: string;
      type: 'js' | 'css' | 'asset';
      size: number;
      gzipSize: number;
      brotliSize: number;
      code: string;
      modules: Array<{ id: string; size: number }>;
    }>;
    totalSize: number;
    totalGzipSize: number;
    totalBrotliSize: number;
    buildTime: number;
    warnings: string[];
    errors: string[];
  } | null;
  isBuilding: boolean;
}

interface Emits {
  build: [];
}

const props = defineProps<Props>();
const emit = defineEmits<Emits>();

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)}MB`;
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}
</script>

<style scoped>
.build-panel {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}

.panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.5rem 0.75rem;
  background: var(--color-surface);
  border-bottom: 1px solid var(--color-border);
}

.panel-title {
  font-weight: 600;
  font-size: 0.75rem;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--color-text-muted);
}

.build-content {
  flex: 1;
  overflow: auto;
  padding: 1rem;
}

.no-build {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 100%;
  color: var(--color-text-muted);
  text-align: center;
  gap: 1rem;
}

.no-build .icon {
  width: 48px;
  height: 48px;
  opacity: 0.3;
}

.building-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 100%;
  color: var(--color-text-secondary);
  gap: 1rem;
}

.spinner {
  width: 24px;
  height: 24px;
  border: 2px solid var(--color-border);
  border-top-color: var(--color-primary);
  border-radius: 50%;
  animation: spin 1s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.build-errors {
  margin-bottom: 1rem;
}

.errors-title,
.warnings-title,
.summary-title {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.8125rem;
  font-weight: 600;
  margin-bottom: 0.5rem;
}

.errors-title { color: var(--color-error); }
.warnings-title { color: var(--color-warning); }
.summary-title { color: var(--color-text); }

.errors-list,
.warnings-list {
  list-style: none;
  padding: 0;
  margin: 0;
}

.error-item,
.warning-item {
  padding: 0.5rem 0.75rem;
  background: var(--color-surface);
  border-radius: var(--radius-sm);
  margin-bottom: 0.375rem;
  font-size: 0.8125rem;
  font-family: var(--font-mono);
  word-break: break-word;
}

.error-item { border-left: 3px solid var(--color-error); color: var(--color-error); }
.warning-item { border-left: 3px solid var(--color-warning); color: var(--color-warning); }

.build-summary {
  border-top: 1px solid var(--color-border);
  padding-top: 1rem;
}

.summary-stats {
  display: flex;
  gap: 1rem;
  padding: 0.75rem;
  background: var(--color-surface);
  border-radius: var(--radius-md);
  margin-bottom: 1rem;
  flex-wrap: wrap;
}

.stat {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.125rem;
  padding: 0.5rem 1rem;
  flex: 1;
  min-width: 80px;
}

.stat-value {
  font-size: 1.125rem;
  font-weight: 700;
  font-family: var(--font-mono);
  color: var(--color-text);
}

.stat-label {
  font-size: 0.625rem;
  font-weight: 500;
  color: var(--color-text-muted);
  text-transform: uppercase;
  letter-spacing: 0.025em;
}

.chunks-list {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
}
</style>