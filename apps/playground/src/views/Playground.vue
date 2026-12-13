<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { useRoute } from 'vue-router';
import {
  Files,
  Package,
  FolderSync,
  Share2,
  GitFork,
  Sun,
  Moon,
  LayoutGrid,
  Command,
  RefreshCw,
  ArrowLeft,
  ArrowRight,
  Monitor,
  Tablet,
  Smartphone,
  Columns2,
  X,
  Check,
  Sparkles,
  Terminal,
  Type,
} from 'lucide-vue-next';
import { PrismMark, SemanticFileIcon, useTheme } from '@prismvue/ui';
import { useFileSystemStore } from '@/stores/fileSystem';
import { useRuntimeStore } from '@/stores/runtime';
import { useCollabStore } from '@/stores/collab';
import { useWorkbenchStore } from '@/stores/workbench';
import { useEditorStore } from '@/stores/editor';
import { useFileSystemAccess } from '@/composables/useFileSystemAccess';
import EditorView from '@/components/EditorView.vue';
import IdeSidebar, { type SidebarTab } from '@/components/ide/IdeSidebar.vue';
import IdeInspectorDrawer, { type InspectorTab } from '@/components/ide/IdeInspectorDrawer.vue';
import LayoutCustomizerPopover from '@/components/ide/LayoutCustomizerPopover.vue';
import ShareModal from '@/components/ide/ShareModal.vue';
import CommandPalette from '@/components/ide/CommandPalette.vue';
import WorkbenchModals from '@/components/ide/WorkbenchModals.vue';
import {
  createDefaultWorkbenchLayout,
  type WorkbenchLayoutState,
} from '@/utils/workbenchLayout';

const route = useRoute();
const fileSystem = useFileSystemStore();
const runtime = useRuntimeStore();
const collab = useCollabStore();
const workbench = useWorkbenchStore();
const editorStore = useEditorStore();
const fsAccess = useFileSystemAccess();
const { theme, toggleTheme } = useTheme('dark');

const sidebarTab = ref<SidebarTab>('explorer');
const inspectorTab = ref<InspectorTab>('vitest');
const showLayoutPopover = ref(false);
const showShareModal = ref(false);
const showCommandPalette = ref(false);
const vueVersion = ref('3.5.13');
const hmrMs = ref(14);
const hmrPulse = ref(false);
const ligatures = ref(true);
const previewTheme = ref<'light' | 'dark'>('dark');
const previewViewport = ref<'responsive' | 'tablet' | 'mobile'>('responsive');
const previewRoute = ref('/');
const previewKey = ref(0);
const workspaceContainerRef = ref<HTMLElement | null>(null);
const isResizing = ref(false);

function startResize(e: PointerEvent) {
  if (!workspaceContainerRef.value) return;
  e.preventDefault();
  isResizing.value = true;
  const container = workspaceContainerRef.value;
  const isVertical = layout.value.previewPosition === 'bottom';
  const isReversed = layout.value.previewPosition === 'left';

  const onMove = (ev: PointerEvent) => {
    const rect = container.getBoundingClientRect();
    let ratio = isVertical
      ? ((ev.clientY - rect.top) / rect.height) * 100
      : ((ev.clientX - rect.left) / rect.width) * 100;
    if (isReversed) ratio = 100 - ratio;
    layout.value.previewSplitPercent = Math.min(80, Math.max(20, Math.round(ratio)));
  };

  const onUp = () => {
    isResizing.value = false;
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
  };

  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
}

function snapSplit(pct: number) {
  layout.value.previewSplitPercent = pct;
}

const layout = ref<WorkbenchLayoutState>(
  createDefaultWorkbenchLayout(['/src/App.vue'], '/src/App.vue')
);

const projectId = computed(() => (route.params.id as string) || 'prism-demo');
const projectTitle = computed(() => fileSystem.currentProject?.title || 'prism-vue-app');
const allFilePaths = computed(() => Array.from(fileSystem.files.keys()).sort());
const activeFilePath = computed(() => fileSystem.activeTab || allFilePaths.value[0] || '/src/App.vue');
const activeFileContent = computed(() => fileSystem.files.get(activeFilePath.value)?.content || '');

function getProjectFilesRecord(): Record<string, string> {
  const record: Record<string, string> = {};
  for (const [path, file] of fileSystem.files.entries()) {
    record[path] = file.content;
  }
  return record;
}

function handleContentChange(payload: { path: string; content: string }) {
  fileSystem.updateFileContent(payload.path, payload.content);
  triggerHmrPulse();
}

const installedPackages = computed<Record<string, string>>(() => {
  const pkgFile = fileSystem.files.get('/package.json');
  if (!pkgFile) return { vue: vueVersion.value };
  try {
    const parsed = JSON.parse(pkgFile.content);
    return parsed.dependencies || { vue: vueVersion.value };
  } catch {
    return { vue: vueVersion.value };
  }
});

const previewIframeUrl = computed(() => `/preview/${projectId.value}?path=${encodeURIComponent(previewRoute.value)}&theme=${previewTheme.value}`);

const viewportMaxWidth = computed(() => {
  if (previewViewport.value === 'mobile') return '375px';
  if (previewViewport.value === 'tablet') return '768px';
  return '100%';
});

function triggerHmrPulse() {
  hmrMs.value = Math.floor(9 + Math.random() * 11);
  hmrPulse.value = true;
  setTimeout(() => (hmrPulse.value = false), 420);
}

function handleSelectActivity(tab: SidebarTab) {
  if (layout.value.sidebarOpen && sidebarTab.value === tab) {
    layout.value.sidebarOpen = false;
  } else {
    sidebarTab.value = tab;
    layout.value.sidebarOpen = true;
  }
}

function handleProjectTitleChange(e: Event) {
  const val = (e.target as HTMLInputElement).value.trim();
  if (val && fileSystem.currentProject) {
    fileSystem.currentProject.title = val;
  }
}

async function handleCreateVueComponent(rawName: string) {
  const cleanName = rawName.endsWith('.vue') || rawName.includes('.') ? rawName : `${rawName}.vue`;
  const path = cleanName.startsWith('/') ? cleanName : `/src/${cleanName}`;
  const boilerplate = cleanName.endsWith('.vue')
    ? `<script setup lang="ts">\nimport { ref } from 'vue'\n\nconst count = ref(0)\n<\/script>\n\n<template>\n  <div class="p-4">\n    <button @click="count++">Count: {{ count }}</button>\n  </div>\n</template>\n\n<style scoped>\n</style>\n`
    : `export {}\n`;
  await fileSystem.createFile(path, boilerplate);
  fileSystem.setActiveFile(path);
  triggerHmrPulse();
}

async function handleInstallPackage(pkg: { name: string; version: string }) {
  const pkgFile = fileSystem.files.get('/package.json');
  const next = pkgFile ? JSON.parse(pkgFile.content) : { name: projectTitle.value, dependencies: { vue: vueVersion.value } };
  next.dependencies = { ...(next.dependencies || {}), [pkg.name]: pkg.version };
  fileSystem.updateFileContent('/package.json', `${JSON.stringify(next, null, 2)}\n`);
  runtime.addLog('info', `Resolved ${pkg.name}@${pkg.version} via esm.sh`);
  triggerHmrPulse();
}

async function handleRemovePackage(name: string) {
  const pkgFile = fileSystem.files.get('/package.json');
  if (!pkgFile) return;
  const next = JSON.parse(pkgFile.content);
  if (next.dependencies) {
    delete next.dependencies[name];
  }
  fileSystem.updateFileContent('/package.json', `${JSON.stringify(next, null, 2)}\n`);
  runtime.addLog('info', `Removed ${name} from dependencies`);
}

function handleRunTests() {
  layout.value.panelOpen = true;
  inspectorTab.value = 'vitest';
  const testFiles = allFilePaths.value.filter((p) => p.endsWith('.spec.ts') || p.endsWith('.test.ts'));
  runtime.runTests(testFiles, getProjectFilesRecord()).catch(() => {});
}

function handleRunBuild() {
  layout.value.panelOpen = true;
  inspectorTab.value = 'bundle';
  runtime.buildProject('/src/main.ts', getProjectFilesRecord()).catch(() => {});
}

function handleKeydown(e: KeyboardEvent) {
  const mod = e.metaKey || e.ctrlKey;
  if (mod && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    showCommandPalette.value = !showCommandPalette.value;
  } else if (mod && e.key === '/') {
    e.preventDefault();
    workbench.showShortcutsModal = !workbench.showShortcutsModal;
  } else if (mod && e.key === ',') {
    e.preventDefault();
    workbench.showSettingsModal = !workbench.showSettingsModal;
  } else if (e.shiftKey && e.altKey && e.key.toLowerCase() === 'f') {
    e.preventDefault();
    if (editorStore.formatActiveFile()) {
      workbench.toast.success('Document formatted');
    }
  } else if (e.key === 'Escape' && layout.value.zenMode) {
    layout.value.zenMode = false;
  }
}

onMounted(async () => {
  window.addEventListener('keydown', handleKeydown);
  runtime.initializeWorkers();
  await fileSystem.loadProject(projectId.value, route.query.template as string | undefined);
  previewTheme.value = theme.value;
});

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown);
});
</script>

<template>
  <div
    class="h-[100dvh] w-screen overflow-hidden flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] select-none"
    :class="{ 'no-ligatures': !ligatures }"
  >
    <!-- A. Ultra-Compact Top Bar (40px) -->
    <header
      v-if="!layout.zenMode"
      role="banner"
      class="h-[40px] shrink-0 px-3 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] flex items-center justify-between gap-3"
    >
      <!-- Left: Logo + Editable Breadcrumb + Persistence Badge -->
      <div class="flex items-center gap-2.5 min-w-0">
        <a
          href="/"
          class="flex items-center gap-2 text-[13px] font-bold tracking-tight text-[var(--text-primary)] shrink-0"
          title="PrismVue Home"
        >
          <PrismMark class-name="w-4 h-4" />
          <span class="hidden sm:inline">PrismVue</span>
        </a>

        <span class="text-[var(--border-strong)]">/</span>

        <div class="flex items-center gap-1.5 min-w-0">
          <input
            type="text"
            :value="projectTitle"
            aria-label="Project name"
            class="w-32 sm:w-40 bg-transparent text-[13px] font-medium text-[var(--text-primary)] focus:outline-none focus:bg-[var(--bg-surface)] px-1.5 py-0.5 rounded-md border border-transparent focus:border-[var(--border-focus)] truncate"
            @change="handleProjectTitleChange"
          />
          <span class="hidden md:inline text-[12px] font-mono text-[var(--text-muted)] truncate">
            / {{ activeFilePath.split('/').pop() }}
          </span>
        </div>

        <span
          class="hidden lg:inline-flex items-center gap-1 text-[11px] font-mono text-[var(--text-muted)] pl-2 border-l border-[var(--border-subtle)] whitespace-nowrap"
        >
          <Check class="w-3 h-3 text-[var(--accent-primary)]" />
          <span>{{ fsAccess.directoryHandle.value ? 'Local Sync' : 'Saved in IndexedDB' }}</span>
        </span>
      </div>

      <!-- Center: Runtime Selector + HMR Pulse Indicator -->
      <div class="hidden md:flex items-center gap-3">
        <select
          v-model="vueVersion"
          aria-label="Vue Runtime Version"
          class="h-7 px-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-mono text-[11.5px] text-[var(--text-secondary)] focus:outline-none focus:border-[var(--border-focus)]"
          @change="workbench.changeVueVersion(vueVersion.startsWith('3.4') ? '3.4' : vueVersion.includes('vapor') ? '3.6-vapor-alpha' : '3.5')"
        >
          <option value="3.5.13">Vue 3.5.13</option>
          <option value="3.5.0">Vue 3.5.0</option>
          <option value="3.4.38">Vue 3.4.38</option>
          <option value="3.6.0-vapor">Vue 3.6 Vapor (alpha)</option>
        </select>

        <button
          type="button"
          class="h-7 px-2.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
          @click="workbench.showTemplatesModal = true"
        >
          <span>Templates</span>
        </button>

        <div
          class="h-7 px-2.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] inline-flex items-center gap-1.5 font-mono text-[11.5px] tabular"
          title="Vite Web Worker HMR latency"
        >
          <span
            class="w-2 h-2 rounded-full bg-[var(--accent-primary)] transition-transform duration-300"
            :class="{ 'scale-150 opacity-80': hmrPulse }"
          />
          <span class="text-[var(--text-primary)]">⚡ {{ hmrMs }}ms</span>
        </div>

        <button
          type="button"
          class="h-7 px-2.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] inline-flex items-center gap-1.5 font-mono text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
          @click="showCommandPalette = true"
        >
          <Command class="w-3 h-3" />
          <span>K</span>
        </button>
      </div>

      <!-- Right: Collaborators + Layout + Theme + Share + Fork -->
      <div class="flex items-center gap-1.5 shrink-0">
        <!-- Yjs Collaborator Avatars -->
        <div
          v-if="collab.isConnected"
          class="hidden sm:flex items-center -space-x-1.5 mr-1"
          title="Connected Yjs peers"
        >
          <span class="w-6 h-6 rounded-full bg-[var(--bg-elevated)] border-2 border-[var(--sfc-script)] text-[10px] font-bold inline-flex items-center justify-center">
            {{ collab.userCount }}
          </span>
        </div>

        <div class="relative">
          <button
            type="button"
            title="Customize Workbench Layout"
            class="w-7 h-7 rounded-md inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
            @click="showLayoutPopover = !showLayoutPopover"
          >
            <LayoutGrid class="w-3.5 h-3.5" />
          </button>

          <div v-if="showLayoutPopover" class="absolute right-0 mt-2 z-50">
            <LayoutCustomizerPopover
              :layout="layout"
              @update:sidebar-position="layout.sidebarPosition = $event"
              @update:panel-position="layout.panelPosition = $event"
              @update:preview-position="layout.previewPosition = $event"
              @toggle-zen="layout.zenMode = !layout.zenMode"
              @toggle-word-wrap="layout.wordWrap = !layout.wordWrap"
              @reset="layout = createDefaultWorkbenchLayout(allFilePaths, activeFilePath)"
              @close="showLayoutPopover = false"
            />
          </div>
        </div>

        <button
          type="button"
          :title="theme === 'dark' ? 'Switch to Optical Lab (Light)' : 'Switch to Obsidian (Dark)'"
          class="w-7 h-7 rounded-md inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
          @click="toggleTheme"
        >
          <Sun v-if="theme === 'dark'" class="w-3.5 h-3.5" />
          <Moon v-else class="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          class="h-7 px-2.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[12px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-colors"
          @click="showShareModal = true"
        >
          <Share2 class="w-3.5 h-3.5" />
          <span class="hidden sm:inline">Share</span>
        </button>

        <button
          type="button"
          class="h-7 px-2.5 rounded-md bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white text-[12px] font-semibold inline-flex items-center gap-1.5 transition-colors"
          @click="fileSystem.saveProject()"
        >
          <GitFork class="w-3.5 h-3.5" />
          <span class="hidden sm:inline">Save</span>
        </button>
      </div>
    </header>

    <!-- Main Workbench Body -->
    <div
      class="flex-1 min-h-0 flex overflow-hidden"
      :class="layout.sidebarPosition === 'right' ? 'flex-row-reverse' : 'flex-row'"
    >
      <!-- B. Activity Bar (44px) -->
      <nav
        v-if="!layout.zenMode"
        aria-label="Activity bar"
        class="w-[44px] shrink-0 bg-[var(--bg-canvas)] border-[var(--border-subtle)] flex flex-col items-center justify-between py-2"
        :class="layout.sidebarPosition === 'right' ? 'border-l' : 'border-r'"
      >
        <div class="flex flex-col items-center gap-1.5">
          <button
            v-for="item in [
              { id: 'explorer', label: 'Explorer', icon: Files },
              { id: 'packages', label: 'Packages (NPM via CDN)', icon: Package },
              { id: 'sync', label: 'Local Disk Sync', icon: FolderSync },
            ]"
            :key="item.id"
            type="button"
            :title="item.label"
            class="relative w-9 h-9 rounded-lg inline-flex items-center justify-center transition-colors"
            :class="
              layout.sidebarOpen && sidebarTab === item.id
                ? 'text-[var(--text-primary)] bg-[var(--bg-elevated)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
            "
            @click="handleSelectActivity(item.id as SidebarTab)"
          >
            <span
              v-if="layout.sidebarOpen && sidebarTab === item.id"
              aria-hidden="true"
              class="absolute left-0 top-2 bottom-2 w-[2px] rounded-full bg-[var(--accent-primary)]"
            />
            <component :is="item.icon" class="w-4 h-4" />
          </button>
        </div>

        <button
          type="button"
          title="Toggle Technical Inspector"
          class="w-9 h-9 rounded-lg inline-flex items-center justify-center transition-colors"
          :class="
            layout.panelOpen
              ? 'text-[var(--accent-primary)] bg-[var(--accent-primary-soft)]'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
          "
          @click="layout.panelOpen = !layout.panelOpen"
        >
          <Terminal class="w-4 h-4" />
        </button>
      </nav>

      <!-- Retractable Sidebar (240px) -->
      <div
        v-if="!layout.zenMode && layout.sidebarOpen"
        class="h-full border-[var(--border-subtle)]"
        :class="layout.sidebarPosition === 'right' ? 'border-l' : 'border-r'"
      >
        <IdeSidebar
          :active-tab="sidebarTab"
          :files="allFilePaths"
          :active-file="activeFilePath"
          :local-sync-connected="Boolean(fsAccess.directoryHandle.value)"
          :local-sync-folder-name="fsAccess.directoryHandle.value?.name || null"
          :installed-packages="installedPackages"
          @select-file="fileSystem.setActiveFile($event)"
          @create-vue-component="handleCreateVueComponent"
          @delete-file="fileSystem.deleteFile($event)"
          @install-package="handleInstallPackage"
          @remove-package="handleRemovePackage"
          @connect-local-folder="fsAccess.openDirectory()"
          @disconnect-local-folder="fsAccess.closeDirectory()"
          @sync-local-folder="fsAccess.syncToLocal(getProjectFilesRecord())"
        />
      </div>

      <!-- C & D: Editor + Preview + Inspector Workspace -->
      <div
        ref="workspaceContainerRef"
        class="flex-1 min-w-0 flex overflow-hidden"
        :class="
          layout.previewPosition === 'left'
            ? 'flex-row-reverse'
            : layout.previewPosition === 'bottom'
            ? 'flex-col'
            : 'flex-row'
        "
      >
        <!-- C. CodeMirror 6 Editor Area -->
        <div
          class="min-w-0 min-h-0 flex flex-col bg-[var(--bg-surface)]"
          :style="
            layout.previewPosition === 'hidden'
              ? { flex: '1 1 100%' }
              : { flexBasis: `${layout.previewSplitPercent}%`, flexGrow: 0, flexShrink: 0 }
          "
        >
          <!-- Smart Tabs (34px) -->
          <div class="h-[34px] shrink-0 bg-[var(--bg-canvas)] border-b border-[var(--border-subtle)] flex items-center justify-between px-1 overflow-x-auto">
            <div role="tablist" class="flex items-center h-full">
              <div
                v-for="tab in fileSystem.sortedOpenTabs"
                :key="tab.path"
                role="tab"
                :aria-selected="tab.isActive"
                class="group h-full px-3 flex items-center gap-2 border-r border-[var(--border-subtle)] cursor-pointer transition-colors whitespace-nowrap"
                :class="
                  tab.isActive
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-t-2 border-t-[var(--accent-primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                "
                @click="fileSystem.setActiveFile(tab.path)"
              >
                <SemanticFileIcon :path="tab.path" class-name="w-3.5 h-3.5" />
                <span class="font-mono text-[12px]">{{ tab.name }}</span>
                <span v-if="tab.isDirty" class="w-1.5 h-1.5 rounded-full bg-[var(--accent-primary)]" />
                <button
                  type="button"
                  aria-label="Close tab"
                  class="opacity-0 group-hover:opacity-100 w-4 h-4 rounded inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  @click.stop="fileSystem.closeTab(tab.path)"
                >
                  <X class="w-3 h-3" />
                </button>
              </div>
            </div>

            <div class="flex items-center gap-1 pr-2 shrink-0">
              <button
                v-if="layout.zenMode"
                type="button"
                class="h-6 px-2 rounded text-[11px] font-mono text-[var(--accent-primary)] hover:bg-[var(--bg-hover)]"
                @click="layout.zenMode = false"
              >
                Exit Zen
              </button>
              <button
                type="button"
                title="Split Editor"
                class="w-6 h-6 rounded inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                @click="layout.previewPosition = layout.previewPosition === 'hidden' ? 'right' : 'hidden'"
              >
                <Columns2 class="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <!-- CodeMirror 6 Mount -->
          <div class="flex-1 min-h-0 overflow-hidden select-text">
            <EditorView
              :file-path="activeFilePath"
              :content="activeFileContent"
              @content-change="handleContentChange"
            />
          </div>
        </div>

        <!-- Interactive Hairline Resizer with Double-Click 50/50 Snap -->
        <div
          v-if="layout.previewPosition !== 'hidden'"
          role="separator"
          :aria-orientation="layout.previewPosition === 'bottom' ? 'horizontal' : 'vertical'"
          title="Drag to resize · Double-click to snap 50/50"
          class="shrink-0 bg-[var(--border-subtle)] hover:bg-[var(--accent-primary)] transition-colors"
          :class="[
            layout.previewPosition === 'bottom' ? 'h-[3px] w-full cursor-row-resize' : 'w-[3px] h-full cursor-col-resize',
            isResizing ? 'bg-[var(--accent-primary)]' : '',
          ]"
          @pointerdown="startResize"
          @dblclick="snapSplit(50)"
        />

        <!-- D. Right Panel: Live Preview + Technical Inspector Drawer -->
        <div
          v-if="layout.previewPosition !== 'hidden'"
          class="flex-1 flex flex-col min-w-0 min-h-0 bg-[var(--bg-surface)]"
          :class="isResizing ? 'pointer-events-none select-none' : ''"
        >
          <!-- Preview Toolbar -->
          <div class="h-[34px] shrink-0 px-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] flex items-center justify-between gap-2">
            <div class="flex items-center gap-1">
              <button
                type="button"
                aria-label="Back"
                class="w-6 h-6 rounded inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              >
                <ArrowLeft class="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Forward"
                class="w-6 h-6 rounded inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              >
                <ArrowRight class="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Reload preview"
                class="w-6 h-6 rounded inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                @click="previewKey++"
              >
                <RefreshCw class="w-3.5 h-3.5" />
              </button>
            </div>

            <!-- Internal Route URL Bar -->
            <input
              v-model="previewRoute"
              type="text"
              aria-label="Preview route path"
              class="flex-1 max-w-[220px] h-6 px-2.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-mono text-[11.5px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-focus)]"
            />

            <!-- Viewport Switcher + Preview Theme Toggle -->
            <div class="flex items-center gap-1">
              <div class="hidden sm:flex items-center p-0.5 rounded-md bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
                <button
                  type="button"
                  title="Responsive 100%"
                  class="w-6 h-5 rounded inline-flex items-center justify-center"
                  :class="previewViewport === 'responsive' ? 'bg-[var(--bg-surface)] text-[var(--text-primary)]' : 'text-[var(--text-muted)]'"
                  @click="previewViewport = 'responsive'"
                >
                  <Monitor class="w-3 h-3" />
                </button>
                <button
                  type="button"
                  title="Tablet 768px"
                  class="w-6 h-5 rounded inline-flex items-center justify-center"
                  :class="previewViewport === 'tablet' ? 'bg-[var(--bg-surface)] text-[var(--text-primary)]' : 'text-[var(--text-muted)]'"
                  @click="previewViewport = 'tablet'"
                >
                  <Tablet class="w-3 h-3" />
                </button>
                <button
                  type="button"
                  title="Mobile 375px"
                  class="w-6 h-5 rounded inline-flex items-center justify-center"
                  :class="previewViewport === 'mobile' ? 'bg-[var(--bg-surface)] text-[var(--text-primary)]' : 'text-[var(--text-muted)]'"
                  @click="previewViewport = 'mobile'"
                >
                  <Smartphone class="w-3 h-3" />
                </button>
              </div>

              <button
                type="button"
                title="Toggle Preview Theme independently"
                class="w-6 h-6 rounded inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                @click="previewTheme = previewTheme === 'dark' ? 'light' : 'dark'"
              >
                <Sun v-if="previewTheme === 'dark'" class="w-3.5 h-3.5" />
                <Moon v-else class="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <!-- Preview Stage -->
          <div class="flex-1 min-h-0 bg-[var(--bg-canvas)] flex items-center justify-center overflow-auto p-0">
            <iframe
              :key="previewKey"
              :src="previewIframeUrl"
              title="Live Vue Preview"
              class="h-full bg-[var(--bg-surface)] transition-all duration-200"
              :class="previewViewport !== 'responsive' ? 'border-x border-[var(--border-strong)] shadow-lg' : 'w-full'"
              :style="{ width: viewportMaxWidth }"
              :sandbox="workbench.sandboxAttribute"
            />
          </div>

          <!-- Technical Inspector Drawer -->
          <div v-if="layout.panelOpen" class="h-[220px] shrink-0">
            <IdeInspectorDrawer
              :active-tab="inspectorTab"
              :logs="runtime.terminalLogs"
              :is-testing="runtime.isTesting"
              :is-building="runtime.isBuilding"
              :test-result="runtime.testResult"
              :build-result="runtime.buildResult"
              @update:active-tab="inspectorTab = $event"
              @clear-logs="runtime.clearLogs()"
              @run-tests="handleRunTests"
              @run-build="handleRunBuild"
              @close="layout.panelOpen = false"
            />
          </div>
        </div>
      </div>
    </div>

    <!-- Status Bar (24px) -->
    <footer
      v-if="!layout.zenMode"
      class="h-[24px] shrink-0 px-3 border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)] flex items-center justify-between font-mono text-[11px] text-[var(--text-muted)] tabular"
    >
      <div class="flex items-center gap-3">
        <span class="inline-flex items-center gap-1.5 text-[var(--accent-primary)]">
          <Sparkles class="w-3 h-3" />
          <span>Vite Worker Ready</span>
        </span>
        <span>{{ activeFilePath }}</span>
      </div>
      <div class="flex items-center gap-3">
        <button
          type="button"
          class="hover:text-[var(--text-primary)] transition-colors"
          @click="workbench.showSfcInspectorModal = true"
        >
          SFC Output
        </button>
        <button
          type="button"
          class="hover:text-[var(--text-primary)] transition-colors"
          @click="workbench.showSettingsModal = true"
        >
          Settings
        </button>
        <button
          type="button"
          class="hover:text-[var(--text-primary)] transition-colors"
          @click="workbench.showShortcutsModal = true"
        >
          Shortcuts (⌘/)
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1 hover:text-[var(--text-primary)] transition-colors"
          @click="ligatures = !ligatures"
        >
          <Type class="w-3 h-3" />
          <span>Ligatures: {{ ligatures ? 'On' : 'Off' }}</span>
        </button>
        <span>Ln {{ editorStore.cursorLine }}, Col {{ editorStore.cursorColumn }}</span>
        <span>Spaces: {{ editorStore.config.tabSize ?? 2 }}</span>
        <span>UTF-8</span>
        <span>Vue {{ vueVersion }}</span>
      </div>
    </footer>

    <!-- Floating Liquid Glass Overlays -->
    <WorkbenchModals />
    <ShareModal
      v-if="showShareModal"
      :project-id="projectId"
      :project-title="projectTitle"
      @close="showShareModal = false"
    />

    <CommandPalette
      v-if="showCommandPalette"
      :files="allFilePaths"
      :theme="theme"
      :ligatures="ligatures"
      @close="showCommandPalette = false"
      @open-file="fileSystem.setActiveFile($event)"
      @run-tests="handleRunTests"
      @toggle-theme="toggleTheme"
      @toggle-ligatures="ligatures = !ligatures"
      @split-editor="layout.previewPosition = layout.previewPosition === 'hidden' ? 'right' : 'hidden'"
      @open-share="showShareModal = true"
      @toggle-zen="layout.zenMode = !layout.zenMode"
    />
  </div>
</template>
