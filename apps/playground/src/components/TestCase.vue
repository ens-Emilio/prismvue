<template>
  <div class="test-case" :class="test.status" role="listitem">
    <svg class="test-icon" :class="test.status" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
      <svg v-if="test.status === 'pass'">
        <polyline points="20 6 9 17 4 12"/>
      </svg>
      <svg v-else-if="test.status === 'fail'">
        <line x1="18" y1="6" x2="6" y2="18"/>
        <line x1="6" y1="6" x2="18" y2="18"/>
      </svg>
      <svg v-else>
        <line x1="4" y1="12" x2="20" y2="12"/>
      </svg>
    </svg>
    <span class="test-name">{{ test.name }}</span>
    <span class="test-duration">{{ formatDuration(test.duration) }}</span>
    <div class="test-error" v-if="test.error && test.status === 'fail'">
      <pre>{{ test.error }}</pre>
    </div>
  </div>
</template>

<script setup lang="ts">
interface Props {
  test: {
    name: string;
    status: 'pass' | 'fail' | 'skip';
    duration: number;
    error?: string;
  };
}

const props = defineProps<Props>();

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}
</script>

<style scoped>
.test-case {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.375rem 0.5rem;
  border-radius: var(--radius-sm);
  font-size: 0.8125rem;
  transition: background var(--transition-fast);
}

.test-case:hover {
  background: var(--color-surface-hover);
}

.test-icon {
  width: 14px;
  height: 14px;
  flex-shrink: 0;
}

.test-case.pass .test-icon { color: var(--color-success); }
.test-case.fail .test-icon { color: var(--color-error); }
.test-case.skip .test-icon { color: var(--color-text-muted); }

.test-name {
  flex: 1;
  color: var(--color-text);
}

.test-case.skip .test-name {
  color: var(--color-text-muted);
}

.test-duration {
  font-family: var(--font-mono);
  font-size: 0.7rem;
  color: var(--color-text-muted);
}

.test-error {
  margin-top: 0.5rem;
  padding: 0.5rem;
  background: rgba(203, 36, 49, 0.1);
  border-radius: var(--radius-sm);
  font-size: 0.7rem;
  color: var(--color-error);
  overflow: auto;
  max-height: 200px;
}

.test-error pre {
  margin: 0;
  white-space: pre-wrap;
  word-break: break-word;
}
</style>