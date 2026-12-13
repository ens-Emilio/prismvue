<template>
  <div class="terminal-panel">
    <div class="terminal-header">
      <div class="terminal-tabs">
        <button
          v-for="session in sessions"
          :key="session.id"
          type="button"
          class="terminal-tab"
          :class="{ active: session.id === activeSessionId && viewMode === 'shell' }"
          @click="selectSession(session.id)"
        >
          <span>{{ session.title }}</span>
        </button>
        <button
          type="button"
          class="terminal-tab add-tab"
          title="New terminal tab"
          @click="addSession"
        >
          +
        </button>
        <button
          type="button"
          class="terminal-tab"
          :class="{ active: viewMode === 'output' }"
          @click="viewMode = 'output'"
        >
          Output ({{ outputChannel }})
        </button>
      </div>
      <div class="terminal-actions">
        <select
          v-if="viewMode === 'output'"
          v-model="outputChannel"
          class="channel-select"
          aria-label="Output channel"
        >
          <option v-for="ch in outputChannelNames" :key="ch" :value="ch">{{ ch }}</option>
        </select>
        <button
          class="btn btn-ghost"
          @click="handleClear"
          aria-label="Clear terminal"
          title="Clear"
        >
          Clear
        </button>
      </div>
    </div>

    <div
      v-if="viewMode === 'output'"
      class="terminal-content"
      role="log"
      aria-live="polite"
      aria-label="Output channel"
    >
      <div v-if="channelEntries.length === 0" class="terminal-line info">
        <span class="log-message">No output in {{ outputChannel }} channel yet.</span>
      </div>
      <div
        v-for="(entry, idx) in channelEntries"
        :key="idx"
        class="terminal-line"
        :class="entry.level"
      >
        <span class="log-time">{{ formatTime(entry.timestamp) }}</span>
        <span class="log-level" :class="entry.level">{{ entry.level.toUpperCase() }}</span>
        <span class="log-message">{{ entry.message }}</span>
      </div>
    </div>

    <div
      v-else
      class="terminal-content"
      ref="contentRef"
      role="log"
      aria-live="polite"
      aria-label="Terminal output"
      @click="inputRef?.focus()"
    >
      <div v-for="(log, index) in logs" :key="`ext-${index}`" class="terminal-line" :class="log.level">
        <span class="log-time">{{ formatTime(log.timestamp) }}</span>
        <span class="log-level" :class="log.level">{{ log.level.toUpperCase() }}</span>
        <span class="log-message">{{ log.message }}</span>
      </div>

      <div
        v-for="(entry, idx) in activeEntries"
        :key="`sh-${idx}`"
        class="terminal-line"
        :class="entry.kind"
      >
        <template v-if="entry.kind === 'command'">
          <span class="prompt">{{ entry.cwd }} $</span>
          <span class="log-message">{{ entry.text }}</span>
        </template>
        <template v-else>
          <span class="log-message">
            <template v-for="(seg, sIdx) in entry.segments" :key="sIdx">
              <span :style="segmentStyle(seg)">{{ seg.text }}</span>
            </template>
            <template v-if="entry.links.length > 0">
              <button
                v-for="link in entry.links"
                :key="link.raw"
                type="button"
                class="terminal-link-chip"
                @click.stop="openFileLink(link.filePath)"
              >
                Open {{ link.raw }}
              </button>
            </template>
          </span>
        </template>
      </div>

      <div class="terminal-input-line">
        <span class="prompt">{{ currentCwd }} $</span>
        <input
          v-model="commandInput"
          type="text"
          class="terminal-input"
          ref="inputRef"
          @keydown.enter.prevent="executeCommand"
          @keydown.up.prevent="navigateHistory('prev')"
          @keydown.down.prevent="navigateHistory('next')"
          @keydown.tab.prevent="handleTabComplete"
          placeholder="ls, pnpm add pinia, prism gen component Card, prism doctor..."
          aria-label="Terminal input"
        />
      </div>
      <div v-if="completionHint" class="completion-hint">
        {{ completionHint }}
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, nextTick } from 'vue';
import {
  TerminalSessionManager,
  parseAnsiSegments,
  parseTerminalFileLinks,
  DEFAULT_OUTPUT_CHANNELS,
  type AnsiSegment,
  type TerminalFileLink,
} from '@/features/terminal';
import { useFileSystemStore } from '@/stores/fileSystem';
import { useWorkbenchStore } from '@/stores/workbench';

interface Props {
  logs: Array<{ level: string; message: string; timestamp: number }>;
}

interface Emits {
  clear: [];
}

const props = defineProps<Props>();
const emit = defineEmits<Emits>();

interface ShellLine {
  kind: 'command' | 'stdout' | 'stderr';
  cwd?: string;
  text: string;
  segments: AnsiSegment[];
  links: TerminalFileLink[];
}

const fsStore = useFileSystemStore();
const workbench = useWorkbenchStore();

const contentRef = ref<HTMLDivElement | null>(null);
const inputRef = ref<HTMLInputElement | null>(null);
const commandInput = ref('');
const completionHint = ref('');
const viewMode = ref<'shell' | 'output'>('shell');
const outputChannel = ref<string>(DEFAULT_OUTPUT_CHANNELS[0] ?? 'Vite Worker');
const outputChannelNames = computed(() => workbench.outputChannels.listChannels());
const channelEntries = computed(() => workbench.outputChannels.getEntries(outputChannel.value));

function createAdapter() {
  const filesProxy: Record<string, string> = {};
  fsStore.files.forEach((f, path) => {
    if (!f.isDirectory) filesProxy[path] = f.content;
  });
  return {
    files: filesProxy,
    onWriteFile: (path: string, content: string) => {
      if (fsStore.files.has(path)) {
        fsStore.updateFile(path, content);
      } else {
        fsStore.createFile(path, content);
      }
    },
    onDeleteFile: (path: string) => {
      fsStore.deleteFile(path);
    },
  };
}

const sessionManager = new TerminalSessionManager(() => createAdapter());
const initialSession = sessionManager.createSession('bash 1');
const activeSessionId = ref(initialSession.id);
const sessionVersion = ref(0);
const sessionLines = ref<Record<string, ShellLine[]>>({
  [initialSession.id]: [
    {
      kind: 'stdout',
      text: 'PrismVue Virtual Shell ready. Type "help", "ls", "pnpm add <pkg>", or "prism doctor".',
      segments: parseAnsiSegments(
        'PrismVue Virtual Shell ready. Type "help", "ls", "pnpm add <pkg>", or "prism doctor".'
      ),
      links: [],
    },
  ],
});

const sessions = computed(() => {
  void sessionVersion.value;
  return sessionManager.listSessions();
});

const activeEntries = computed(() => sessionLines.value[activeSessionId.value] ?? []);
const currentCwd = computed(() => {
  void sessionVersion.value;
  return sessionManager.getSession(activeSessionId.value)?.shell.getCwd() ?? '/';
});

function selectSession(id: string) {
  viewMode.value = 'shell';
  activeSessionId.value = id;
  sessionManager.switchSession(id);
}

function addSession() {
  const count = sessionManager.listSessions().length + 1;
  const created = sessionManager.createSession(`bash ${count}`);
  sessionLines.value[created.id] = [];
  activeSessionId.value = created.id;
  viewMode.value = 'shell';
  sessionVersion.value++;
}

function formatTime(timestamp: number): string {
  const date = new Date(timestamp);
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function segmentStyle(seg: AnsiSegment): Record<string, string> {
  const style: Record<string, string> = {};
  if (seg.style.color) style.color = seg.style.color;
  if (seg.style.bold) style.fontWeight = '700';
  if (seg.style.dim) style.opacity = '0.7';
  if (seg.style.underline) style.textDecoration = 'underline';
  return style;
}

function openFileLink(filePath: string) {
  const clean = filePath.replace(/^\/+/, '');
  if (fsStore.files.has(clean)) {
    fsStore.setActiveFile(clean);
  }
}

async function executeCommand(): Promise<void> {
  const cmd = commandInput.value.trim();
  if (!cmd) return;
  completionHint.value = '';

  const session = sessionManager.getSession(activeSessionId.value);
  if (!session) return;

  // Keep shell adapter synced with latest VFS
  const filesMap = session.shell.getFiles();
  fsStore.files.forEach((f, path) => {
    if (!f.isDirectory) filesMap[path] = f.content;
  });

  const list = sessionLines.value[activeSessionId.value] ?? [];
  list.push({
    kind: 'command',
    cwd: session.shell.getCwd(),
    text: cmd,
    segments: [],
    links: [],
  });
  commandInput.value = '';

  if (cmd === 'clear') {
    sessionLines.value[activeSessionId.value] = [];
    emit('clear');
    return;
  }

  const res = await session.shell.exec(cmd);
  if (res.stdout) {
    for (const line of res.stdout.split('\n')) {
      list.push({
        kind: 'stdout',
        text: line,
        segments: parseAnsiSegments(line),
        links: parseTerminalFileLinks(line),
      });
    }
  }
  if (res.stderr) {
    for (const line of res.stderr.split('\n')) {
      list.push({
        kind: 'stderr',
        text: line,
        segments: parseAnsiSegments(line),
        links: parseTerminalFileLinks(line),
      });
    }
  }
  sessionLines.value[activeSessionId.value] = [...list];
  sessionVersion.value++;

  await nextTick();
  scrollToBottom();
}

function navigateHistory(dir: 'prev' | 'next') {
  const session = sessionManager.getSession(activeSessionId.value);
  if (!session) return;
  const val = dir === 'prev' ? session.shell.prev() : session.shell.next();
  if (val !== null) commandInput.value = val;
}

function handleTabComplete() {
  const session = sessionManager.getSession(activeSessionId.value);
  if (!session) return;
  const res = session.shell.complete(commandInput.value);
  commandInput.value = res.completed;
  completionHint.value = res.suggestions.length > 1 ? res.suggestions.slice(0, 8).join('  ') : '';
}

function handleClear() {
  if (viewMode.value === 'output') {
    workbench.outputChannels.clear(outputChannel.value);
  } else {
    sessionLines.value[activeSessionId.value] = [];
    emit('clear');
  }
}

function scrollToBottom(): void {
  if (contentRef.value) {
    contentRef.value.scrollTop = contentRef.value.scrollHeight;
  }
}

watch(
  () => props.logs.length,
  () => {
    nextTick(() => scrollToBottom());
  }
);
</script>

<style scoped>
.terminal-panel {
  display: flex;
  flex-direction: column;
  height: 100%;
  background-color: var(--bg-canvas, #0d1117);
  font-family: 'JetBrains Mono', monospace;
  font-size: 12.5px;
}

.terminal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 10px;
  border-bottom: 1px solid var(--border-subtle, #21262d);
  gap: 8px;
}

.terminal-tabs {
  display: flex;
  align-items: center;
  gap: 4px;
  overflow-x: auto;
}

.terminal-tab {
  padding: 3px 8px;
  border-radius: 6px;
  font-size: 11px;
  color: var(--text-muted, #8b949e);
  background: transparent;
  border: 1px solid transparent;
  cursor: pointer;
}

.terminal-tab.active {
  color: var(--text-primary, #e6edf3);
  background: var(--bg-surface, #161b22);
  border-color: var(--border-subtle, #30363d);
}

.terminal-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}

.channel-select {
  background: var(--bg-surface, #161b22);
  color: var(--text-primary, #e6edf3);
  border: 1px solid var(--border-subtle, #30363d);
  border-radius: 6px;
  padding: 2px 6px;
  font-size: 11px;
}

.terminal-content {
  flex: 1;
  overflow-y: auto;
  padding: 8px 12px;
  line-height: 1.55;
}

.terminal-line {
  display: flex;
  align-items: baseline;
  gap: 8px;
  white-space: pre-wrap;
  word-break: break-word;
}

.terminal-line.stderr,
.terminal-line.error {
  color: #f85149;
}

.terminal-line.warn {
  color: #d29922;
}

.terminal-line.success {
  color: #3fb950;
}

.log-time {
  color: var(--text-muted, #6e7681);
  font-size: 11px;
}

.log-level {
  font-size: 10px;
  font-weight: 700;
}

.terminal-input-line {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 6px;
}

.prompt {
  color: #42b883;
  font-weight: 600;
  white-space: nowrap;
}

.terminal-input {
  flex: 1;
  background: transparent;
  border: none;
  outline: none;
  color: var(--text-primary, #e6edf3);
  font-family: inherit;
  font-size: inherit;
}

.completion-hint {
  margin-top: 4px;
  font-size: 11px;
  color: var(--text-muted, #8b949e);
}

.terminal-link-chip {
  margin-left: 8px;
  padding: 1px 6px;
  border-radius: 4px;
  font-size: 11px;
  background: rgba(66, 184, 131, 0.15);
  color: #42b883;
  border: 1px solid rgba(66, 184, 131, 0.35);
  cursor: pointer;
}
</style>
