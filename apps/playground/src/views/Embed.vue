<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { useRoute } from 'vue-router';
import { RotateCcw, Terminal, ExternalLink } from 'lucide-vue-next';
import { SemanticFileIcon } from '@prismvue/ui';
import {
  parseEmbedUrlParams,
  extractStatelessProjectFromUrl,
  filterVisibleFiles,
  buildOpenInPrismVueUrl,
  applyEmbedTokensToElement,
} from '@prismvue/embed-sdk';
import { useFileSystemStore } from '@/stores/fileSystem';
import { useRuntimeStore } from '@/stores/runtime';
import EditorView from '@/components/EditorView.vue';

const route = useRoute();
const fileSystem = useFileSystemStore();
const runtime = useRuntimeStore();

const projectId = computed(() => (route.params.id as string) || 'prism-demo');
const activeFilePath = computed(() => fileSystem.activeTab || Array.from(fileSystem.files.keys())[0] || '/src/App.vue');
const activeFileContent = computed(() => fileSystem.files.get(activeFilePath.value)?.content || '');
const showConsole = ref(false);
const previewKey = ref(0);

function handleContentChange(payload: { path: string; content: string }) {
  fileSystem.updateFileContent(payload.path, payload.content);
}

const errorCount = computed(() =>
  runtime.terminalLogs.filter((l) => l.level === 'error').length
);

const previewUrl = computed(() => {
  const theme = (route.query.theme as string) || 'auto';
  return `/embed-preview/${projectId.value}?theme=${theme}`;
});

function handleReset() {
  fileSystem.loadProject(projectId.value);
  previewKey.value += 1;
}

const embedParams = computed(() =>
  typeof window !== 'undefined' ? parseEmbedUrlParams(window.location.search) : {}
);

const visibleTabs = computed(() => {
  const hidden = embedParams.value.hideFiles ?? [];
  if (hidden.length === 0) return fileSystem.sortedOpenTabs;
  const map: Record<string, string> = {};
  for (const tab of fileSystem.sortedOpenTabs) map[tab.path] = '';
  const visible = new Set(Object.keys(filterVisibleFiles(map, hidden)));
  return fileSystem.sortedOpenTabs.filter((t) => visible.has(t.path));
});

function openInPlayground() {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const url = buildOpenInPrismVueUrl({
    projectId: projectId.value,
    baseUrl: origin,
    file: activeFilePath.value,
    theme: embedParams.value.theme,
  });
  window.open(url, '_blank', 'noopener,noreferrer');
}

function applyTheme(mode: string) {
  if (mode === 'dark') {
    document.documentElement.classList.add('dark');
  } else if (mode === 'light') {
    document.documentElement.classList.remove('dark');
  } else if (mode === 'auto') {
    const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
    document.documentElement.classList.toggle('dark', Boolean(prefersDark));
  }
}

function applyTokens(tokens: Record<string, string>) {
  const root = document.documentElement;
  for (const [key, value] of Object.entries(tokens)) {
    if (key.startsWith('--pv-')) {
      root.style.setProperty(key, value);
    }
  }
}

function handleParentMessage(event: MessageEvent) {
  const msg = event.data;
  if (!msg || typeof msg.type !== 'string') return;
  if (msg.type === 'embed:set-theme' || msg.type === 'embed:setTheme') {
    const nextTheme = msg.payload?.theme || msg.theme;
    if (typeof nextTheme === 'string') applyTheme(nextTheme);
  } else if (msg.type === 'embed:set-tokens' || msg.type === 'embed:setTokens') {
    const tokens = msg.payload?.tokens || msg.tokens;
    if (tokens && typeof tokens === 'object') applyTokens(tokens);
  }
}

onMounted(async () => {
  window.addEventListener('message', handleParentMessage);
  const params = embedParams.value;
  applyTheme(params.theme || (route.query.theme as string) || 'auto');
  if (params.tokens) {
    applyEmbedTokensToElement(document.documentElement, params.tokens);
  }
  const stateless =
    typeof window !== 'undefined' ? extractStatelessProjectFromUrl(window.location.href) : null;
  if (stateless && Object.keys(stateless.files).length > 0) {
    const now = Date.now();
    const map = new Map();
    for (const [p, content] of Object.entries(stateless.files)) {
      map.set(p, { path: p, content, isDirectory: false, size: content.length, modifiedAt: now, createdAt: now });
    }
    fileSystem.files = map;
    const first = params.file || Object.keys(stateless.files)[0];
    if (first) {
      fileSystem.openTabs = [first];
      fileSystem.activeTab = first;
    }
  } else {
    await fileSystem.loadProject(projectId.value);
    if (params.file && fileSystem.files.has(params.file)) {
      fileSystem.setActiveFile(params.file);
    }
  }
  window.parent?.postMessage({ type: 'embed:ready', project: fileSystem.currentProject }, '*');
});

onUnmounted(() => {
  window.removeEventListener('message', handleParentMessage);
});
</script>

<template>
  <div
    class="h-[100dvh] w-full flex flex-col overflow-hidden bg-[var(--pv-bg,var(--bg-canvas))] text-[var(--text-primary)]"
    :style="{ borderRadius: 'var(--pv-radius, 0px)' }"
  >
    <!-- Minimal File Tabs Bar -->
    <div class="h-[34px] shrink-0 px-2 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] flex items-center gap-1 overflow-x-auto">
      <button
        v-for="tab in visibleTabs"
        :key="tab.path"
        type="button"
        class="h-7 px-2.5 rounded-md inline-flex items-center gap-1.5 font-mono text-[12px] transition-colors whitespace-nowrap shrink-0"
        :class="
          tab.isActive
            ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)] font-medium'
            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-transparent'
        "
        @click="fileSystem.setActiveFile(tab.path)"
      >
        <SemanticFileIcon :path="tab.path" class-name="w-3.5 h-3.5" />
        <span>{{ tab.name }}</span>
      </button>
    </div>

    <!-- Responsive Split: Stacked < 640px, Side-by-side >= 640px -->
    <div class="flex-1 min-h-0 flex flex-col sm:flex-row overflow-hidden">
      <div class="flex-1 min-h-0 border-b sm:border-b-0 sm:border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
        <EditorView
          :file-path="activeFilePath"
          :content="activeFileContent"
          @content-change="handleContentChange"
        />
      </div>

      <div class="flex-1 min-h-0 flex flex-col bg-[var(--bg-surface)] overflow-hidden">
        <iframe
          :key="previewKey"
          :src="previewUrl"
          title="PrismVue Embedded Preview"
          class="flex-1 w-full border-0"
          allow="clipboard-read; clipboard-write"
          sandbox="allow-scripts allow-same-origin allow-forms allow-modals"
        />

        <!-- Optional Compact Console Drawer -->
        <div
          v-if="showConsole"
          class="h-28 shrink-0 border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2 overflow-y-auto font-mono text-[11.5px] space-y-1"
        >
          <div v-if="runtime.terminalLogs.length === 0" class="text-[var(--text-muted)]">
            No console output.
          </div>
          <div
            v-for="(entry, idx) in runtime.terminalLogs"
            :key="idx"
            :class="entry.level === 'error' ? 'text-[var(--status-error)]' : 'text-[var(--text-secondary)]'"
          >
            {{ entry.message }}
          </div>
        </div>
      </div>
    </div>

    <!-- Minimal 28px Footer -->
    <footer class="h-[28px] shrink-0 px-3 border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)] flex items-center justify-between text-[11.5px]">
      <div class="flex items-center gap-3">
        <button
          type="button"
          class="inline-flex items-center gap-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
          @click="handleReset"
        >
          <RotateCcw class="w-3 h-3" />
          <span>Reset</span>
        </button>

        <button
          type="button"
          class="inline-flex items-center gap-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
          @click="showConsole = !showConsole"
        >
          <Terminal class="w-3 h-3" />
          <span>Console</span>
          <span
            v-if="errorCount > 0"
            class="px-1.5 rounded-full bg-[var(--status-error)]/15 text-[var(--status-error)] font-mono text-[10px] tabular"
          >
            {{ errorCount }}
          </span>
        </button>
      </div>

      <button
        type="button"
        class="inline-flex items-center gap-1 font-medium text-[var(--pv-accent,var(--accent-primary))] hover:underline"
        @click="openInPlayground"
      >
        <span>Open in PrismVue</span>
        <ExternalLink class="w-3 h-3" />
      </button>
    </footer>
  </div>
</template>
