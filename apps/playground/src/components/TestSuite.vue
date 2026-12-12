<template>
  <div class="test-suite" role="listitem">
    <div class="suite-header" @click="expanded = !expanded" role="button" tabindex="0" @keydown.enter="expanded = !expanded" @keydown.space.prevent="expanded = !expanded">
      <svg class="suite-toggle" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
        <polyline :points="expanded ? '18 15 12 9 6 15' : '6 9 12 15 18 9'"/>
      </svg>
      <span class="suite-name">{{ suite.name }}</span>
      <span class="suite-stats">
        <span class="stat passed">{{ passedCount }}</span>
        <span class="stat failed">{{ failedCount }}</span>
        <span class="stat skipped">{{ skippedCount }}</span>
        <span class="stat duration">{{ formatDuration(suiteDuration) }}</span>
      </span>
    </div>
    <div class="suite-tests" v-show="expanded" role="list">
      <TestCase
        v-for="test in suite.tests"
        :key="test.name"
        :test="test"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue';
import TestCase from './TestCase.vue';

interface Props {
  suite: {
    name: string;
    tests: Array<{
      name: string;
      status: 'pass' | 'fail' | 'skip';
      duration: number;
      error?: string;
    }>;
  };
}

const props = defineProps<Props>();
const expanded = ref(true);

const passedCount = computed(() => props.suite.tests.filter(t => t.status === 'pass').length);
const failedCount = computed(() => props.suite.tests.filter(t => t.status === 'fail').length);
const skippedCount = computed(() => props.suite.tests.filter(t => t.status === 'skip').length);
const suiteDuration = computed(() => props.suite.tests.reduce((sum, t) => sum + t.duration, 0));

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}
</script>

<style scoped>
.test-suite {
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  overflow: hidden;
}

.suite-header {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.5rem 0.75rem;
  background: var(--color-surface);
  cursor: pointer;
  transition: background var(--transition-fast);
}

.suite-header:hover {
  background: var(--color-surface-hover);
}

.suite-toggle {
  width: 14px;
  height: 14px;
  flex-shrink: 0;
  color: var(--color-text-secondary);
  transition: transform var(--transition-fast);
}

.suite-name {
  flex: 1;
  font-weight: 500;
  font-size: 0.8125rem;
  color: var(--color-text);
}

.suite-stats {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  font-size: 0.7rem;
  font-family: var(--font-mono);
}

.stat {
  display: flex;
  align-items: center;
  gap: 0.25rem;
}

.stat.passed { color: var(--color-success); }
.stat.failed { color: var(--color-error); }
.stat.skipped { color: var(--color-text-muted); }
.stat.duration { color: var(--color-text-secondary); }

.suite-tests {
  padding: 0.5rem 0.75rem;
  border-top: 1px solid var(--color-border);
}
</style>