<template>
  <div class="terminal-panel">
    <div class="terminal-header">
      <span class="terminal-title">Terminal</span>
      <div class="terminal-actions">
        <button class="btn btn-ghost" @click="$emit('clear')" aria-label="Clear terminal" title="Clear">
          <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
          </svg>
        </button>
      </div>
    </div>
    <div class="terminal-content" ref="contentRef" role="log" aria-live="polite" aria-label="Terminal output">
      <div v-for="(log, index) in logs" :key="index" class="terminal-line" :class="log.level">
        <span class="log-time">{{ formatTime(log.timestamp) }}</span>
        <span class="log-level" :class="log.level">{{ log.level.toUpperCase() }}</span>
        <span class="log-message">{{ log.message }}</span>
      </div>
      <div class="terminal-input-line">
        <span class="prompt">$</span>
        <input type="text" class="terminal-input" ref="inputRef" @keydown.enter="executeCommand" placeholder="Enter command..." aria-label="Terminal input" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, watch, nextTick, onMounted } from 'vue';

interface Props {
  logs: Array<{ level: string; message: string; timestamp: number }>;
}

interface Emits {
  clear: [];
}

const props = defineProps<Props>();
const emit = defineEmits<Emits>();

const contentRef = ref<HTMLDivElement | null>(null);
const inputRef = ref<HTMLInputElement | null>(null);
const commandHistory: string[] = [];
let historyIndex = -1;

function formatTime(timestamp: number): string {
  const date = new Date(timestamp);
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function executeCommand(event: KeyboardEvent): void {
  const input = event.target as HTMLInputElement;
  const command = input.value.trim();
  
  if (!command) return;
  
  commandHistory.push(command);
  historyIndex = commandHistory.length;
  
  const logLine = document.createElement('div');
  logLine.className = 'terminal-line user-command';
  logLine.innerHTML = `<span class="prompt">$</span> <span class="log-message">${escapeHtml(command)}</span>`;
  contentRef.value?.insertBefore(logLine, inputRef.value?.parentElement ?? null);
  
  input.value = '';
  
  handleCommand(command);
  
  nextTick(() => {
    scrollToBottom();
  });
}

function handleCommand(command: string): void {
  const args = command.split(' ');
  const cmd = (args[0] ?? '').toLowerCase();
  
  switch (cmd) {
    case 'clear':
      emit('clear');
      break;
    case 'help':
      addLog('info', 'Available commands: clear, help, ls, pwd, npm, node, version');
      break;
    case 'ls':
      addLog('info', 'src/  public/  package.json  vite.config.ts  tsconfig.json');
      break;
    case 'pwd':
      addLog('info', '/project');
      break;
    case 'version':
      addLog('info', 'PrismVue Playground v0.1.0');
      break;
    case 'npm':
      if (args[1] === 'install') {
        addLog('info', 'Installing packages...');
        setTimeout(() => addLog('success', 'Packages installed successfully'), 1000);
      } else if (args[1] === 'run' && args[2] === 'dev') {
        addLog('info', 'Starting dev server...');
        setTimeout(() => addLog('success', 'Dev server running at http://localhost:5173'), 500);
      } else {
        addLog('error', `npm: unknown command ${args[1]}`);
      }
      break;
    default:
      addLog('error', `Command not found: ${cmd}`);
  }
}

function addLog(level: string, message: string): void {
  const logLine = document.createElement('div');
  logLine.className = `terminal-line ${level}`;
  logLine.innerHTML = `
    <span class="log-time">${formatTime(Date.now())}</span>
    <span class="log-level ${level}">${level.toUpperCase()}</span>
    <span class="log-message">${escapeHtml(message)}</span>
  `;
  contentRef.value?.insertBefore(logLine, inputRef.value?.parentElement ?? null);
  scrollToBottom();
}

function escapeHtml(text: string): string {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function scrollToBottom(): void {
  contentRef.value?.scrollTo({ top: contentRef.value.scrollHeight, behavior: 'smooth' });
}

watch(() => props.logs, () => {
  nextTick(() => {
    scrollToBottom();
  });
}, { deep: true });

onMounted(() => {
  nextTick(() => {
    scrollToBottom();
    inputRef.value?.focus();
  });
});
</script>

<style scoped>
.terminal-panel {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: #0d1117;
  color: #e6edf3;
  font-family: var(--font-mono);
  font-size: 0.75rem;
  line-height: 1.5;
}

.terminal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.5rem 0.75rem;
  background: #161b22;
  border-bottom: 1px solid #30363d;
}

.terminal-title {
  font-weight: 600;
  font-size: 0.75rem;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: #8b949e;
}

.terminal-content {
  flex: 1;
  overflow: auto;
  padding: 0.75rem;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.terminal-line {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
  padding: 0.125rem 0;
  word-break: break-word;
}

.terminal-line.user-command {
  color: #58a6ff;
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

.log-level.info { color: #58a6ff; }
.log-level.success { color: #3fb950; }
.log-level.warning { color: #d29922; }
.log-level.error { color: #f85149; }

.log-message {
  flex: 1;
  white-space: pre-wrap;
  word-break: break-word;
}

.terminal-input-line {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-top: 0.5rem;
}

.prompt {
  color: #58a6ff;
  flex-shrink: 0;
}

.terminal-input {
  flex: 1;
  background: transparent;
  border: none;
  color: #e6edf3;
  font-family: inherit;
  font-size: inherit;
  outline: none;
}

.terminal-input::placeholder {
  color: #484f58;
}
</style>