<template>
  <div class="problem-item" role="listitem" @click="handleClick" @keydown.enter="handleClick" @keydown.space.prevent="handleClick" tabindex="0">
    <div class="problem-icon" :class="diagnostic.severity" aria-hidden="true">
      <svg v-if="diagnostic.severity === 'error'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <circle cx="12" cy="12" r="10"/>
        <line x1="15" y1="9" x2="9" y2="15"/>
        <line x1="9" y1="9" x2="15" y2="15"/>
      </svg>
      <svg v-else-if="diagnostic.severity === 'warning'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
        <line x1="12" y1="9" x2="12" y2="13"/>
        <line x1="12" y1="17" x2="12.01" y2="17"/>
      </svg>
      <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <circle cx="12" cy="12" r="10"/>
        <line x1="12" y1="16" x2="12" y2="12"/>
        <line x1="12" y1="8" x2="12.01" y2="8"/>
      </svg>
    </div>
    <div class="problem-details">
      <div class="problem-message">{{ diagnostic.message }}</div>
      <div class="problem-location">
        <span class="problem-file">{{ diagnostic.filePath }}</span>
        <span class="problem-position">:{{ getLineNumber(diagnostic.from) }}:{{ getColumnNumber(diagnostic.from) }}</span>
        <span class="problem-source" v-if="diagnostic.source">[{{ diagnostic.source }}]</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
interface Props {
  diagnostic: {
    filePath: string;
    from: number;
    to: number;
    severity: 'error' | 'warning' | 'info' | 'hint';
    message: string;
    source?: string;
  };
}

interface Emits {
  open: [string, number, number];
}

const props = defineProps<Props>();
const emit = defineEmits<Emits>();

function getLineNumber(offset: number): number {
  // In a real implementation, this would use the editor's document
  return Math.floor(offset / 80) + 1; // Approximation
}

function getColumnNumber(offset: number): number {
  return (offset % 80) + 1; // Approximation
}

function handleClick(): void {
  emit('open', props.diagnostic.filePath, props.diagnostic.from, props.diagnostic.to);
}
</script>

<style scoped>
.problem-item {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
  padding: 0.5rem;
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: background var(--transition-fast);
}

.problem-item:hover {
  background: var(--color-surface-hover);
}

.problem-item:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: -2px;
}

.problem-icon {
  width: 16px;
  height: 16px;
  flex-shrink: 0;
  margin-top: 0.125rem;
}

.problem-icon.error { color: var(--color-error); }
.problem-icon.warning { color: var(--color-warning); }
.problem-icon.info { color: var(--color-text-secondary); }
.problem-icon.hint { color: var(--color-text-muted); }

.problem-details {
  flex: 1;
  min-width: 0;
}

.problem-message {
  font-size: 0.8125rem;
  color: var(--color-text);
  margin-bottom: 0.125rem;
  word-break: break-word;
}

.problem-location {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  font-size: 0.7rem;
  color: var(--color-text-muted);
  font-family: var(--font-mono);
}

.problem-source {
  color: var(--color-text-secondary);
}
</style>