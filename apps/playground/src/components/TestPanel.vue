<template>
  <div class="test-panel">
    <div class="panel-header">
      <span class="panel-title">Tests</span>
      <div class="panel-actions">
        <button class="btn btn-ghost" @click="$emit('run')" :disabled="isRunning" aria-label="Run tests" title="Run Tests">
          <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <polygon points="5 3 19 12 5 21 5 3"/>
          </svg>
          {{ isRunning ? 'Running...' : 'Run Tests' }}
        </button>
      </div>
    </div>
    <div class="test-content">
      <div v-if="!result && !isRunning" class="no-tests">
        <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M9 18l6-6-6-6"/>
          <path d="M21 18l-6-6 6-6"/>
        </svg>
        <p>No test results</p>
        <button class="btn btn-primary" @click="$emit('run')">Run Tests</button>
      </div>
      <div v-else-if="isRunning" class="running-state">
        <div class="spinner" aria-label="Running tests"></div>
        <p>Running tests...</p>
      </div>
      <div v-else-if="result" class="test-results">
        <div class="test-summary">
          <div class="summary-item passed">
            <span class="summary-count">{{ result.passed }}</span>
            <span class="summary-label">Passed</span>
          </div>
          <div class="summary-item failed">
            <span class="summary-count">{{ result.failed }}</span>
            <span class="summary-label">Failed</span>
          </div>
          <div class="summary-item skipped">
            <span class="summary-count">{{ result.skipped }}</span>
            <span class="summary-label">Skipped</span>
          </div>
          <div class="summary-item duration">
            <span class="summary-count">{{ formatDuration(result.duration) }}</span>
            <span class="summary-label">Duration</span>
          </div>
        </div>
        <div class="test-suites" role="list" aria-label="Test suites">
          <TestSuite
            v-for="suite in result.suites"
            :key="suite.name"
            :suite="suite"
          />
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import TestSuite from './TestSuite.vue';

interface Props {
  result: {
    passed: number;
    failed: number;
    skipped: number;
    total: number;
    duration: number;
    suites: Array<{
      name: string;
      tests: Array<{
        name: string;
        status: 'pass' | 'fail' | 'skip';
        duration: number;
        error?: string;
      }>;
    }>;
  } | null;
  isRunning: boolean;
}

interface Emits {
  run: [];
}

const props = defineProps<Props>();
const emit = defineEmits<Emits>();

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}
</script>

<style scoped>
.test-panel {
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

.test-content {
  flex: 1;
  overflow: auto;
  padding: 1rem;
}

.no-tests {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 100%;
  color: var(--color-text-muted);
  text-align: center;
  gap: 1rem;
}

.no-tests .icon {
  width: 48px;
  height: 48px;
  opacity: 0.3;
}

.running-state {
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

.test-summary {
  display: flex;
  gap: 1rem;
  padding: 0.75rem;
  background: var(--color-surface);
  border-radius: var(--radius-md);
  margin-bottom: 1rem;
}

.summary-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.25rem;
  padding: 0.5rem 1rem;
  border-radius: var(--radius-sm);
  flex: 1;
}

.summary-item.passed { background: rgba(40, 167, 69, 0.1); }
.summary-item.failed { background: rgba(203, 36, 49, 0.1); }
.summary-item.skipped { background: rgba(138, 148, 158, 0.1); }
.summary-item.duration { background: var(--color-surface-hover); }

.summary-count {
  font-size: 1.5rem;
  font-weight: 700;
  font-family: var(--font-mono);
}

.summary-item.passed .summary-count { color: var(--color-success); }
.summary-item.failed .summary-count { color: var(--color-error); }
.summary-item.skipped .summary-count { color: var(--color-text-muted); }

.summary-label {
  font-size: 0.7rem;
  font-weight: 500;
  color: var(--color-text-secondary);
  text-transform: uppercase;
  letter-spacing: 0.025em;
}

.test-suites {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}
</style>