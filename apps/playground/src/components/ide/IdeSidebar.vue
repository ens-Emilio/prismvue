<script setup lang="ts">
import { ref, computed } from 'vue';
import {
  FilePlus,
  FolderSync,
  Package,
  Plus,
  Check,
  Trash2,
  RefreshCw,
  HardDrive,
} from 'lucide-vue-next';
import { SemanticFileIcon } from '@prismvue/ui';

export type SidebarTab = 'explorer' | 'packages' | 'sync';

const props = defineProps<{
  activeTab: SidebarTab;
  files: string[];
  activeFile: string | null;
  localSyncConnected: boolean;
  localSyncFolderName: string | null;
  installedPackages: Record<string, string>;
}>();

const emit = defineEmits<{
  (e: 'selectFile', path: string): void;
  (e: 'createVueComponent', name: string): void;
  (e: 'deleteFile', path: string): void;
  (e: 'installPackage', pkg: { name: string; version: string }): void;
  (e: 'removePackage', name: string): void;
  (e: 'connectLocalFolder'): void;
  (e: 'disconnectLocalFolder'): void;
  (e: 'syncLocalFolder'): void;
}>();

const creatingFile = ref(false);
const newFileName = ref('');
const packageQuery = ref('');

const catalogPackages = [
  { name: 'pinia', version: '2.2.4', description: 'Intuitive Vue Store', cdn: 'esm.sh', gzipKb: 2.1 },
  { name: '@vueuse/core', version: '11.2.0', description: 'Collection of Vue Composition Utilities', cdn: 'esm.sh', gzipKb: 14.2 },
  { name: 'lucide-vue-next', version: '0.460.0', description: 'Crisp SVG icons for Vue 3', cdn: 'esm.sh', gzipKb: 3.4 },
  { name: 'vue-router', version: '4.4.5', description: 'Official router for Vue.js', cdn: 'esm.sh', gzipKb: 8.8 },
  { name: 'zod', version: '3.23.8', description: 'TypeScript-first schema validation', cdn: 'jsdelivr', gzipKb: 12.6 },
  { name: 'reka-ui', version: '2.0.0', description: 'Headless accessible Vue primitives', cdn: 'esm.sh', gzipKb: 11.4 },
];

const filteredCatalog = computed(() => {
  const q = packageQuery.value.trim().toLowerCase();
  if (!q) return catalogPackages;
  return catalogPackages.filter(
    (p) => p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q)
  );
});

function submitNewFile() {
  const trimmed = newFileName.value.trim();
  if (!trimmed) {
    creatingFile.value = false;
    return;
  }
  emit('createVueComponent', trimmed);
  newFileName.value = '';
  creatingFile.value = false;
}
</script>

<template>
  <aside
    class="w-[240px] shrink-0 bg-[var(--bg-surface)] flex flex-col h-full overflow-hidden select-none"
    aria-label="Workspace sidebar"
  >
    <!-- Explorer Tab -->
    <template v-if="activeTab === 'explorer'">
      <div class="h-9 px-3 border-b border-[var(--border-subtle)] flex items-center justify-between">
        <span class="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          Explorer
        </span>
        <button
          type="button"
          title="New Vue Component (.vue)"
          class="w-6 h-6 rounded-md inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
          @click="creatingFile = true"
        >
          <FilePlus class="w-3.5 h-3.5" />
        </button>
      </div>

      <div v-if="creatingFile" class="p-2 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
        <input
          v-model="newFileName"
          type="text"
          placeholder="ComponentName.vue"
          autofocus
          class="w-full h-7 px-2 rounded-md border border-[var(--border-focus)] bg-[var(--bg-surface)] font-mono text-[12px] text-[var(--text-primary)] focus:outline-none"
          @keydown.enter="submitNewFile"
          @keydown.esc="creatingFile = false"
          @blur="submitNewFile"
        />
      </div>

      <div class="flex-1 overflow-y-auto py-1.5 px-1.5 space-y-0.5">
        <div
          v-for="path in files"
          :key="path"
          class="group flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg cursor-pointer transition-colors"
          :class="
            activeFile === path
              ? 'bg-[var(--accent-primary-soft)] text-[var(--text-primary)] font-medium'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
          "
          @click="emit('selectFile', path)"
        >
          <span class="flex items-center gap-2 min-w-0">
            <SemanticFileIcon :path="path" class-name="w-3.5 h-3.5 shrink-0" />
            <span class="font-mono text-[12px] truncate">{{ path.replace(/^\//, '') }}</span>
          </span>
          <button
            v-if="files.length > 1"
            type="button"
            title="Delete file"
            class="opacity-0 group-hover:opacity-100 w-5 h-5 rounded inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--status-error)] transition-opacity"
            @click.stop="emit('deleteFile', path)"
          >
            <Trash2 class="w-3 h-3" />
          </button>
        </div>
      </div>
    </template>

    <!-- Packages (NPM via CDN) Tab -->
    <template v-else-if="activeTab === 'packages'">
      <div class="h-9 px-3 border-b border-[var(--border-subtle)] flex items-center justify-between">
        <span class="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          Packages (CDN)
        </span>
        <Package class="w-3.5 h-3.5 text-[var(--text-muted)]" />
      </div>

      <div class="p-2.5 border-b border-[var(--border-subtle)]">
        <input
          v-model="packageQuery"
          type="search"
          placeholder="Search esm.sh / jsDelivr..."
          class="w-full h-8 px-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--border-focus)]"
        />
      </div>

      <div class="flex-1 overflow-y-auto p-2 space-y-1.5">
        <div
          v-for="pkg in filteredCatalog"
          :key="pkg.name"
          class="p-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 flex flex-col gap-1.5"
        >
          <div class="flex items-center justify-between gap-2">
            <span class="font-mono text-[12px] font-semibold text-[var(--text-primary)] truncate">
              {{ pkg.name }}
            </span>
            <button
              v-if="installedPackages[pkg.name]"
              type="button"
              class="h-6 px-2 rounded-md bg-[var(--accent-primary-soft)] text-[var(--accent-primary)] text-[11px] font-medium inline-flex items-center gap-1 shrink-0"
              @click="emit('removePackage', pkg.name)"
            >
              <Check class="w-3 h-3" />
              <span>Installed</span>
            </button>
            <button
              v-else
              type="button"
              class="h-6 px-2 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[11px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1 shrink-0"
              @click="emit('installPackage', { name: pkg.name, version: pkg.version })"
            >
              <Plus class="w-3 h-3" />
              <span>Add</span>
            </button>
          </div>
          <p class="text-[11px] text-[var(--text-secondary)] leading-snug">{{ pkg.description }}</p>
          <div class="flex items-center justify-between font-mono text-[10px] text-[var(--text-muted)] tabular">
            <span>{{ pkg.cdn }} · v{{ pkg.version }}</span>
            <span>{{ pkg.gzipKb }} kB gz</span>
          </div>
        </div>
      </div>
    </template>

    <!-- Local Sync (File System Access API) Tab -->
    <template v-else>
      <div class="h-9 px-3 border-b border-[var(--border-subtle)] flex items-center justify-between">
        <span class="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          Local Disk Sync
        </span>
        <FolderSync class="w-3.5 h-3.5 text-[var(--text-muted)]" />
      </div>

      <div class="p-3.5 space-y-4 text-[12px]">
        <div class="p-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] space-y-2">
          <div class="flex items-center gap-2 font-medium text-[var(--text-primary)]">
            <HardDrive class="w-4 h-4 text-[var(--accent-primary)]" />
            <span>{{ localSyncConnected ? localSyncFolderName || 'Connected Folder' : 'IndexedDB Only' }}</span>
          </div>
          <p class="text-[11.5px] leading-relaxed text-[var(--text-secondary)]">
            {{
              localSyncConnected
                ? 'Bidirectional File System Access API sync is active. Changes write directly to disk.'
                : 'Connect a local project folder to sync edits between your OS filesystem and PrismVue.'
            }}
          </p>
        </div>

        <div class="flex flex-col gap-2">
          <button
            v-if="!localSyncConnected"
            type="button"
            class="w-full h-9 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
            @click="emit('connectLocalFolder')"
          >
            <FolderSync class="w-3.5 h-3.5" />
            <span>Connect Local Folder</span>
          </button>
          <template v-else>
            <button
              type="button"
              class="w-full h-8 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] font-medium inline-flex items-center justify-center gap-1.5"
              @click="emit('syncLocalFolder')"
            >
              <RefreshCw class="w-3.5 h-3.5" />
              <span>Sync Now</span>
            </button>
            <button
              type="button"
              class="w-full h-8 rounded-lg border border-[var(--border-subtle)] text-[var(--status-error)] hover:bg-[var(--bg-hover)] font-medium"
              @click="emit('disconnectLocalFolder')"
            >
              Disconnect Folder
            </button>
          </template>
        </div>
      </div>
    </template>
  </aside>
</template>
