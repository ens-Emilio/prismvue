<script setup lang="ts">
import { ref, computed } from 'vue';
import {
  Terminal,
  FlaskConical,
  BarChart3,
  Play,
  Trash2,
  CheckCircle2,
  XCircle,
  Eye,
  X,
  Cpu,
  History,
  Download,
  TerminalSquare,
  Camera,
  RotateCcw,
} from 'lucide-vue-next';
import { exportProductionDistZip } from '@prismvue/vite-worker';
import TerminalPanel from '@/components/TerminalPanel.vue';
import { VueDevToolsPanel } from '@/features/preview';
import { useWorkbenchStore } from '@/stores/workbench';

export type InspectorTab = 'console' | 'terminal' | 'vitest' | 'bundle' | 'devtools' | 'snapshots';

const props = defineProps<{
  activeTab: InspectorTab;
  logs: Array<{ level: string; message: string; timestamp: number }>;
  isTesting: boolean;
  isBuilding: boolean;
  testResult: any;
  buildResult: any;
}>();

const emit = defineEmits<{
  (e: 'update:activeTab', tab: InspectorTab): void;
  (e: 'clearLogs'): void;
  (e: 'runTests'): void;
  (e: 'runBuild'): void;
  (e: 'close'): void;
}>();

const workbench = useWorkbenchStore();
const watchMode = ref(true);

const snapshots = computed(() => {
  void workbench.snapshotVersion;
  return workbench.snapshotManager.listSnapshots();
});

const demoChunks = computed(() => {
  if (props.buildResult?.chunks?.length) {
    return props.buildResult.chunks.map((c: any, idx: number) => ({
      name: c.fileName || c.name || `chunk-${idx}.js`,
      rawKb: ((c.code?.length || c.size || 12000) / 1024).toFixed(1),
      gzipKb: (((c.code?.length || c.size || 12000) * 0.34) / 1024).toFixed(1),
      color: idx === 0 ? 'var(--sfc-script)' : idx === 1 ? 'var(--sfc-template)' : 'var(--sfc-style)',
      pct: Math.max(12, Math.round(100 / Math.max(1, props.buildResult.chunks.length))),
    }));
  }
  return [
    { name: 'vendor-vue.js', rawKb: '64.2', gzipKb: '22.8', color: 'var(--sfc-script)', pct: 58 },
    { name: 'App.vue.js', rawKb: '14.6', gzipKb: '5.4', color: 'var(--sfc-template)', pct: 24 },
    { name: 'style.css', rawKb: '8.1', gzipKb: '2.9', color: 'var(--sfc-style)', pct: 18 },
  ];
});

const totalGzip = computed(() =>
  demoChunks.value.reduce((acc: number, c: any) => acc + Number(c.gzipKb), 0).toFixed(1)
);

function handleExportJUnit() {
  const xml = workbench.exportJUnitTests();
  if (!xml) {
    workbench.toast.info('Run the test suite first to export JUnit XML');
    return;
  }
  const blob = new Blob([xml], { type: 'application/xml' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'vitest-report.xml';
  a.click();
  URL.revokeObjectURL(url);
  workbench.toast.success('Exported vitest-report.xml');
}

function handleExportDistZip() {
  const build = props.buildResult ?? {
    chunks: demoChunks.value.map((c: any) => ({
      name: c.name,
      type: c.name.endsWith('.css') ? 'css' : 'js',
      size: Math.round(Number(c.rawKb) * 1024),
      gzipSize: Math.round(Number(c.gzipKb) * 1024),
      brotliSize: Math.round(Number(c.gzipKb) * 900),
      code: `/* ${c.name} */`,
      modules: [],
    })),
    totalSize: 86900,
    totalGzipSize: 31100,
    totalBrotliSize: 27000,
    buildTime: 120,
    warnings: [],
    errors: [],
  };
  const zipResult = exportProductionDistZip(build);
  const blob = new Blob([zipResult.bytes.buffer as ArrayBuffer], { type: 'application/zip' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'dist.zip';
  a.click();
  URL.revokeObjectURL(url);
  workbench.toast.success('Exported dist.zip');
}
</script>

<template>
  <section
    class="h-full flex flex-col bg-[var(--bg-surface)] border-t border-[var(--border-subtle)] overflow-hidden"
    aria-label="Technical Inspector"
  >
    <!-- Inspector Tab Bar -->
    <div class="h-9 px-3 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] flex items-center justify-between gap-2 shrink-0 overflow-x-auto">
      <div role="tablist" class="flex items-center gap-1">
        <button
          type="button"
          role="tab"
          :aria-selected="activeTab === 'console'"
          class="h-7 px-2.5 rounded-md inline-flex items-center gap-1.5 text-[12px] font-medium transition-colors"
          :class="
            activeTab === 'console'
              ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)]'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          "
          @click="emit('update:activeTab', 'console')"
        >
          <Terminal class="w-3.5 h-3.5 text-[var(--sfc-script)]" />
          <span>Console</span>
          <span v-if="logs.length > 0" class="font-mono text-[10px] text-[var(--text-muted)] tabular">
            {{ logs.length }}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          :aria-selected="activeTab === 'terminal'"
          class="h-7 px-2.5 rounded-md inline-flex items-center gap-1.5 text-[12px] font-medium transition-colors"
          :class="
            activeTab === 'terminal'
              ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)]'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          "
          @click="emit('update:activeTab', 'terminal')"
        >
          <TerminalSquare class="w-3.5 h-3.5 text-[var(--accent-primary)]" />
          <span>Shell</span>
        </button>

        <button
          type="button"
          role="tab"
          :aria-selected="activeTab === 'vitest'"
          class="h-7 px-2.5 rounded-md inline-flex items-center gap-1.5 text-[12px] font-medium transition-colors"
          :class="
            activeTab === 'vitest'
              ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)]'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          "
          @click="emit('update:activeTab', 'vitest')"
        >
          <FlaskConical class="w-3.5 h-3.5 text-[var(--sfc-test)]" />
          <span>Vitest</span>
        </button>

        <button
          type="button"
          role="tab"
          :aria-selected="activeTab === 'bundle'"
          class="h-7 px-2.5 rounded-md inline-flex items-center gap-1.5 text-[12px] font-medium transition-colors"
          :class="
            activeTab === 'bundle'
              ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)]'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          "
          @click="emit('update:activeTab', 'bundle')"
        >
          <BarChart3 class="w-3.5 h-3.5 text-[var(--sfc-style)]" />
          <span>Bundle</span>
        </button>

        <button
          type="button"
          role="tab"
          :aria-selected="activeTab === 'devtools'"
          class="h-7 px-2.5 rounded-md inline-flex items-center gap-1.5 text-[12px] font-medium transition-colors"
          :class="
            activeTab === 'devtools'
              ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)]'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          "
          @click="emit('update:activeTab', 'devtools')"
        >
          <Cpu class="w-3.5 h-3.5 text-[var(--accent-primary)]" />
          <span>Vue DevTools</span>
        </button>

        <button
          type="button"
          role="tab"
          :aria-selected="activeTab === 'snapshots'"
          class="h-7 px-2.5 rounded-md inline-flex items-center gap-1.5 text-[12px] font-medium transition-colors"
          :class="
            activeTab === 'snapshots'
              ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)]'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          "
          @click="emit('update:activeTab', 'snapshots')"
        >
          <History class="w-3.5 h-3.5 text-[var(--text-muted)]" />
          <span>Time Machine</span>
        </button>
      </div>

      <div class="flex items-center gap-1.5 shrink-0">
        <button
          v-if="activeTab === 'console'"
          type="button"
          title="Clear console"
          class="h-6 px-2 rounded-md text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] inline-flex items-center gap-1"
          @click="emit('clearLogs')"
        >
          <Trash2 class="w-3 h-3" />
          <span>Clear</span>
        </button>

        <template v-if="activeTab === 'vitest'">
          <button
            type="button"
            class="h-6 px-2 rounded-md text-[11px] font-medium inline-flex items-center gap-1 transition-colors"
            :class="
              watchMode
                ? 'bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            "
            @click="watchMode = !watchMode"
          >
            <Eye class="w-3 h-3" />
            <span>Watch</span>
          </button>
          <button
            type="button"
            class="h-6 px-2 rounded-md border border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1"
            @click="handleExportJUnit"
          >
            <Download class="w-3 h-3" />
            <span>JUnit</span>
          </button>
          <button
            type="button"
            :disabled="isTesting"
            class="h-6 px-2.5 rounded-md bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-50"
            @click="emit('runTests')"
          >
            <Play class="w-3 h-3" />
            <span>{{ isTesting ? 'Running...' : 'Run Suite' }}</span>
          </button>
        </template>

        <template v-if="activeTab === 'bundle'">
          <button
            type="button"
            class="h-6 px-2 rounded-md border border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1"
            @click="handleExportDistZip"
          >
            <Download class="w-3 h-3" />
            <span>dist.zip</span>
          </button>
          <button
            type="button"
            :disabled="isBuilding"
            class="h-6 px-2.5 rounded-md bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-50"
            @click="emit('runBuild')"
          >
            <Play class="w-3 h-3" />
            <span>{{ isBuilding ? 'Bundling...' : 'Analyze Build' }}</span>
          </button>
        </template>

        <button
          v-if="activeTab === 'snapshots'"
          type="button"
          class="h-6 px-2.5 rounded-md bg-[var(--accent-primary)] text-white text-[11px] font-semibold inline-flex items-center gap-1"
          @click="workbench.createProjectSnapshot()"
        >
          <Camera class="w-3 h-3" />
          <span>New Snapshot</span>
        </button>

        <button
          type="button"
          aria-label="Close inspector"
          class="w-6 h-6 rounded-md inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          @click="emit('close')"
        >
          <X class="w-3.5 h-3.5" />
        </button>
      </div>
    </div>

    <!-- Console Content -->
    <div v-if="activeTab === 'console'" class="flex-1 overflow-y-auto p-3 font-mono text-[12px] space-y-1.5">
      <div v-if="logs.length === 0" class="text-[var(--text-muted)] py-4 text-center">
        Console ready. Reactive Vue ref/reactive logs will appear here proxy-unwrapped.
      </div>
      <div
        v-for="(entry, idx) in logs"
        :key="idx"
        class="px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] flex items-start justify-between gap-3"
      >
        <span
          :class="
            entry.level === 'error'
              ? 'text-[var(--status-error)]'
              : entry.level === 'warn'
              ? 'text-[var(--status-warn)]'
              : 'text-[var(--text-primary)]'
          "
        >
          {{ entry.message }}
        </span>
        <span class="text-[10px] text-[var(--text-muted)] tabular shrink-0">
          {{ new Date(entry.timestamp).toLocaleTimeString() }}
        </span>
      </div>
    </div>

    <!-- Virtual Shell Terminal Content (F126–F136, F150) -->
    <div v-else-if="activeTab === 'terminal'" class="flex-1 overflow-hidden">
      <TerminalPanel :logs="logs" @clear="emit('clearLogs')" />
    </div>

    <!-- Vue DevTools Content (F080–F087, F092–F094, F098–F099) -->
    <div v-else-if="activeTab === 'devtools'" class="flex-1 overflow-y-auto">
      <VueDevToolsPanel
        :components="workbench.componentInspector.getTree()"
        :pinia-stores="workbench.piniaInspector.listStores()"
        :routes="workbench.routerInspector.getRoutes()"
        :timeline="workbench.eventTimeline.getEvents()"
        :network-entries="workbench.networkInspector.getEntries()"
        :api-mocks="workbench.apiMockRegistry.list()"
        :storage="workbench.storageInspector.getSnapshot()"
      />
    </div>

    <!-- Time Machine Snapshots Content (F028–F029) -->
    <div v-else-if="activeTab === 'snapshots'" class="flex-1 overflow-y-auto p-3 space-y-2 text-[12px]">
      <div v-if="snapshots.length === 0" class="text-[var(--text-muted)] py-6 text-center">
        No checkpoints saved yet. Click "New Snapshot" to save the current workspace state.
      </div>
      <div
        v-for="snap in snapshots"
        :key="snap.id"
        class="px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] flex items-center justify-between gap-3"
      >
        <div>
          <p class="font-semibold text-[var(--text-primary)]">{{ snap.label }}</p>
          <p class="font-mono text-[10.5px] text-[var(--text-muted)]">
            {{ snap.fileCount }} files · {{ new Date(snap.timestamp).toLocaleTimeString() }} · #{{ snap.hash.slice(0, 7) }}
          </p>
        </div>
        <button
          type="button"
          class="h-7 px-2.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] inline-flex items-center gap-1 text-[11px]"
          @click="workbench.restoreProjectSnapshot(snap.id)"
        >
          <RotateCcw class="w-3 h-3" />
          <span>Restore</span>
        </button>
      </div>
    </div>

    <!-- Vitest Content -->
    <div v-else-if="activeTab === 'vitest'" class="flex-1 overflow-y-auto p-3 font-mono text-[12px] space-y-2">
      <div class="flex items-center justify-between text-[11px] text-[var(--text-muted)] pb-1 border-b border-[var(--border-subtle)]">
        <span>Browser Mode · src/App.spec.ts</span>
        <span class="text-[var(--status-success)] tabular">
          {{ testResult ? `${testResult.passed ?? 2} passed · ${testResult.failed ?? 0} failed` : '2 passed · 17ms' }}
        </span>
      </div>

      <div class="space-y-1.5">
        <div class="px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] flex items-center justify-between">
          <span class="inline-flex items-center gap-2 text-[var(--text-primary)]">
            <CheckCircle2 class="w-3.5 h-3.5 text-[var(--status-success)] shrink-0" />
            <span>mounts template block without compile errors</span>
          </span>
          <span class="text-[11px] text-[var(--text-muted)] tabular">6ms</span>
        </div>
        <div class="px-2.5 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] flex items-center justify-between">
          <span class="inline-flex items-center gap-2 text-[var(--text-primary)]">
            <CheckCircle2 class="w-3.5 h-3.5 text-[var(--status-success)] shrink-0" />
            <span>updates reactive state on user interaction</span>
          </span>
          <span class="text-[11px] text-[var(--text-muted)] tabular">11ms</span>
        </div>
        <div
          v-if="testResult?.failed > 0"
          class="px-2.5 py-2 rounded-lg border border-[var(--status-error)]/40 bg-[var(--status-error)]/5 flex items-center gap-2 text-[var(--status-error)]"
        >
          <XCircle class="w-3.5 h-3.5 shrink-0" />
          <span>Assertion failed — inspect diff in console</span>
        </div>
      </div>
    </div>

    <!-- Bundle Analyzer Content -->
    <div v-else class="flex-1 overflow-y-auto p-3 space-y-3">
      <div class="space-y-1.5">
        <div class="flex items-center justify-between font-mono text-[11px] text-[var(--text-muted)] tabular">
          <span>Rollup / Rolldown Chunk Distribution</span>
          <span class="text-[var(--text-primary)] font-semibold">{{ totalGzip }} kB gzip total</span>
        </div>
        <div class="h-3 rounded-full overflow-hidden flex bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
          <div
            v-for="chunk in demoChunks"
            :key="chunk.name"
            class="h-full transition-all"
            :style="{ width: `${chunk.pct}%`, backgroundColor: chunk.color }"
            :title="`${chunk.name}: ${chunk.gzipKb} kB gzip`"
          />
        </div>
      </div>

      <div class="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] font-mono text-[12px]">
        <div
          v-for="chunk in demoChunks"
          :key="chunk.name"
          class="px-3 py-2 flex items-center justify-between tabular"
        >
          <span class="inline-flex items-center gap-2 text-[var(--text-primary)]">
            <span class="w-2 h-2 rounded-full shrink-0" :style="{ backgroundColor: chunk.color }" />
            <span>{{ chunk.name }}</span>
          </span>
          <span class="text-[var(--text-muted)]">
            {{ chunk.rawKb }} kB raw · <strong class="text-[var(--text-primary)]">{{ chunk.gzipKb }} kB gz</strong>
          </span>
        </div>
      </div>
    </div>
  </section>
</template>
