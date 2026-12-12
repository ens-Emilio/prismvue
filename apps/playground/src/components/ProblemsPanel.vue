<template>
  <div class="problems-panel">
    <div class="panel-header">
      <span class="panel-title">Problems</span>
      <div class="panel-summary">
        <span class="error-count" v-if="errorCount > 0">{{ errorCount }} errors</span>
        <span class="warning-count" v-if="warningCount > 0">{{ warningCount }} warnings</span>
        <span class="info-count" v-if="infoCount > 0">{{ infoCount }} info</span>
      </div>
    </div>
    <div class="problems-list" role="list" aria-label="Problems">
      <div v-if="diagnostics.length === 0" class="no-problems">
        <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/>
          <polyline points="22 4 12 14.01 9 11.01"/>
        </svg>
        <p>No problems detected</p>
      </div>
      <div v-else class="problems-group" v-for="group in groupedDiagnostics" :key="group.severity">
        <div class="group-header">
          <span class="group-severity" :class="group.severity">{{ group.severity }}</span>
          <span class="group-count">{{ group.items.length }}</span>
        </div>
        <ProblemItem
          v-for="item in group.items"
          :key="`${item.filePath}:${item.from}:${item.to}`"
          :diagnostic="item"
          @open="openFile"
        />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import ProblemItem from './ProblemItem.vue';

interface Props {
  diagnostics: Array<{
    filePath: string;
    from: number;
    to: number;
    severity: 'error' | 'warning' | 'info' | 'hint';
    message: string;
    source?: string;
  }>;
}

interface Emits {
  open: [string, number, number];
}

const props = defineProps<Props>();
const emit = defineEmits<Emits>();

const errorCount = computed(() => props.diagnostics.filter(d => d.severity === 'error').length);
const warningCount = computed(() => props.diagnostics.filter(d => d.severity === 'warning').length);
const infoCount = computed(() => props.diagnostics.filter(d => d.severity === 'info' || d.severity === 'hint').length);

const groupedDiagnostics = computed(() => {
  const groups = {
    error: [] as any[],
    warning: [] as any[],
    info: [] as any[],
  };
  
  for (const diagnostic of props.diagnostics) {
    if (diagnostic.severity === 'error') groups.error.push(diagnostic);
    else if (diagnostic.severity === 'warning') groups.warning.push(diagnostic);
    else groups.info.push(diagnostic);
  }
  
  return [
    { severity: 'error', items: groups.error },
    { severity: 'warning', items: groups.warning },
    { severity: 'info', items: groups.info },
  ].filter(g => g.items.length > 0);
});

function openFile(filePath: string, from: number, to: number): void {
  emit('open', filePath, from, to);
}
</script>

<style scoped>
.problems-panel {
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

.panel-summary {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  font-size: 0.7rem;
}

.error-count { color: var(--color-error); font-weight: 500; }
.warning-count { color: var(--color-warning); font-weight: 500; }
.info-count { color: var(--color-text-secondary); font-weight: 500; }

.problems-list {
  flex: 1;
  overflow: auto;
  padding: 0.5rem;
}

.no-problems {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 100%;
  color: var(--color-text-muted);
  text-align: center;
  gap: 0.5rem;
}

.no-problems .icon {
  width: 48px;
  height: 48px;
  opacity: 0.3;
}

.problems-group {
  margin-bottom: 0.75rem;
}

.group-header {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.25rem 0.5rem;
  font-size: 0.625rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.group-severity {
  padding: 0.125rem 0.375rem;
  border-radius: var(--radius-sm);
  font-size: 0.6rem;
}

.group-severity.error { background: var(--color-error); color: white; }
.group-severity.warning { background: var(--color-warning); color: var(--color-text); }
.group-severity.info { background: var(--color-text-secondary); color: white; }

.group-count {
  color: var(--color-text-muted);
}
</style>