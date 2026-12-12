<template>
  <div class="console-panel">
    <div class="panel-header">
      <span class="panel-title">Console</span>
      <div class="panel-actions">
        <button class="btn btn-ghost" @click="clearConsole" aria-label="Clear console" title="Clear">
          <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
          </svg>
        </button>
        <select class="level-filter" v-model="filterLevel" aria-label="Filter by level">
          <option value="all">All</option>
          <option value="error">Errors</option>
          <option value="warning">Warnings</option>
          <option value="info">Info</option>
          <option value="log">Logs</option>
        </select>
      </div>
    </div>
    <div class="console-content" ref="contentRef" role="log" aria-live="polite" aria-label="Console output">
      <div v-for="(log, index) in filteredLogs" :key="index" class="console-line" :class="log.level">
        <span class="log-time">{{ formatTime(log.timestamp) }}</span>
        <span class="log-level" :class="log.level">{{ log.level.toUpperCase() }}</span>
        <span class="log-message" v-html="formatMessage(log.message)"></span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, nextTick, onMounted } from 'vue';

interface Props {
  logs: Array<{ level: string; message: string; timestamp: number }>;
}

interface Emits {
  clear: [];
}

const props = defineProps<Props>();
const emit = defineEmits<Emits>();

const contentRef = ref<HTMLDivElement | null>(null);
const filterLevel = ref<'all' | 'error' | 'warning' | 'info' | 'log'>('all');

const filteredLogs = computed(() => {
  if (filterLevel.value === 'all') return props.logs;
  return props.logs.filter(log => log.level === filterLevel.value);
});

function formatTime(timestamp: number): string {
  const date = new Date(timestamp);
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function formatMessage(message: string): string {
  return message
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
    .replace(/\n/g, '<br>');
}

function clearConsole(): void {
  emit('clear');
}

watch(filteredLogs, () => {
  nextTick(() => {
    scrollToBottom();
  });
}, { deep: true });

function scrollToBottom(): void {
  if (contentRef.value) {
    contentRef.value.scrollTop = contentRef.value.scrollHeight;
  }
}

onMounted(() => {
  nextTick(() => {
    scrollToBottom();
  });
});
</script>

<style scoped>
.console-panel {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: #0d1117;
  color: #e6edf3;
  font-family: var(--font-mono);
  font-size: 0.75rem;
  line-height: 1.5;
}

.panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.5rem 0.75rem;
  background: #161b22;
  border-bottom: 1px solid #30363d;
}

.panel-title {
  font-weight: 600;
  font-size: 0.75rem;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: #8b949e;
}

.panel-actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.level-filter {
  padding: 0.25rem 0.5rem;
  border: 1px solid #30363d;
  border-radius: var(--radius-sm);
  background: #0d1117;
  color: #e6edf3;
  font-size: 0.7rem;
  font-family: var(--font-mono);
  cursor: pointer;
}

.level-filter:focus {
  outline: none;
  border-color: var(--color-primary);
}

.console-content {
  flex: 1;
  overflow: auto;
  padding: 0.75rem;
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
}

.console-line {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
  padding: 0.125rem 0;
  word-break: break-word;
}

.log-time {
  color: #8b949e;
  flex-shrink: 0;
}

.log-level {
  font-weight: 600;
  flex-shrink: 0;
  padding: 0 0.25rem;
  border-radius: 2px;
  font-size: 0.625rem;
}

.log-level.error { color: #f85149; }
.log-level.warning { color: #d29922; }
.log-level.info { color: #58a6ff; }
.log-level.log { color: #8b949e; }

.log-message {
  flex: 1;
  white-space: pre-wrap;
  word-break: break-word;
}
</style>