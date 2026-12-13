<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { DialogRoot, DialogPortal, DialogOverlay, DialogContent, DialogTitle } from 'reka-ui';
import {
  Search,
  FlaskConical,
  Sun,
  Moon,
  Columns2,
  Share2,
  Maximize2,
  Type,
  Sparkles,
  Download,
  Camera,
  Keyboard,
  Settings,
  Layers,
  Code2,
  Wand2,
} from 'lucide-vue-next';
import { SemanticFileIcon } from '@prismvue/ui';
import { UnifiedCommandPalette } from '@/features/terminal';
import { useWorkbenchStore } from '@/stores/workbench';
import { useEditorStore } from '@/stores/editor';

export interface CommandAction {
  id: string;
  label: string;
  category: 'Files' | 'Actions' | 'Symbols' | 'Line';
  shortcut?: string;
  filePath?: string;
  run: () => void;
}

const props = defineProps<{
  files: string[];
  theme: 'light' | 'dark';
  ligatures: boolean;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'openFile', path: string): void;
  (e: 'runTests'): void;
  (e: 'toggleTheme'): void;
  (e: 'toggleLigatures'): void;
  (e: 'splitEditor'): void;
  (e: 'openShare'): void;
  (e: 'toggleZen'): void;
}>();

const workbench = useWorkbenchStore();
const editorStore = useEditorStore();
const paletteEngine = new UnifiedCommandPalette();

const query = ref('');
const inputRef = ref<HTMLInputElement | null>(null);

onMounted(() => {
  inputRef.value?.focus();
});

const allActions = computed<CommandAction[]>(() => [
  {
    id: 'run-tests',
    label: 'Vitest: Run Browser Test Suite',
    category: 'Actions',
    shortcut: '⇧⌘T',
    run: () => emit('runTests'),
  },
  {
    id: 'format-doc',
    label: 'Editor: Format Active Document',
    category: 'Actions',
    shortcut: '⇧⌥F',
    run: () => {
      if (editorStore.formatActiveFile()) workbench.toast.success('Document formatted');
    },
  },
  {
    id: 'organize-imports',
    label: 'Editor: Organize Imports',
    category: 'Actions',
    run: () => {
      if (editorStore.organizeActiveImports()) workbench.toast.success('Imports organized');
    },
  },
  {
    id: 'templates-gallery',
    label: 'Templates: Open Official Vue Templates Gallery',
    category: 'Actions',
    run: () => {
      workbench.showTemplatesModal = true;
    },
  },
  {
    id: 'create-snapshot',
    label: 'Time Machine: Create Local Snapshot Checkpoint',
    category: 'Actions',
    run: () => workbench.createProjectSnapshot(),
  },
  {
    id: 'export-zip',
    label: 'Workspace: Export Project as .zip',
    category: 'Actions',
    run: () => workbench.downloadProjectZip(),
  },
  {
    id: 'migrate-setup',
    label: 'Refactor: Migrate Options API to <script setup>',
    category: 'Actions',
    run: () => workbench.migrateActiveSfcToSetup(),
  },
  {
    id: 'sfc-inspector',
    label: 'Compiler: Inspect Compiled SFC Output (JS/CSS/SSR)',
    category: 'Actions',
    run: () => {
      workbench.showSfcInspectorModal = true;
    },
  },
  {
    id: 'static-analysis',
    label: 'Diagnostics: Run ESLint + Circular Deps + Dead Code Check',
    category: 'Actions',
    run: () => {
      const res = workbench.runStaticDiagnostics();
      workbench.toast.info(
        `Analysis: ${res.lintCount} lint, ${res.circularCount} circular, ${res.deadFilesCount} unused`
      );
    },
  },
  {
    id: 'gen-component',
    label: 'Scaffold: Generate New Vue 3 Component',
    category: 'Actions',
    run: () => workbench.scaffoldFile('component', 'NewWidget'),
  },
  {
    id: 'gen-composable',
    label: 'Scaffold: Generate New Vue Composable (use*.ts)',
    category: 'Actions',
    run: () => workbench.scaffoldFile('composable', 'Feature'),
  },
  {
    id: 'gen-store',
    label: 'Scaffold: Generate New Pinia Store',
    category: 'Actions',
    run: () => workbench.scaffoldFile('store', 'AppState'),
  },
  {
    id: 'open-settings',
    label: 'Preferences: Open IDE Settings (UI & JSON)',
    category: 'Actions',
    shortcut: '⌘,',
    run: () => {
      workbench.showSettingsModal = true;
    },
  },
  {
    id: 'open-shortcuts',
    label: 'Help: Keyboard Shortcuts Cheat Sheet',
    category: 'Actions',
    shortcut: '⌘/',
    run: () => {
      workbench.showShortcutsModal = true;
    },
  },
  {
    id: 'toggle-presentation',
    label: 'View: Toggle Presentation / Live Coding Mode',
    category: 'Actions',
    run: () => workbench.togglePresentationMode(),
  },
  {
    id: 'toggle-theme',
    label:
      props.theme === 'dark'
        ? 'Theme: Switch to Optical Lab (Light)'
        : 'Theme: Switch to Obsidian (Dark)',
    category: 'Actions',
    run: () => emit('toggleTheme'),
  },
  {
    id: 'split-editor',
    label: 'Workbench: Split Editor Right',
    category: 'Actions',
    shortcut: '⌘\\',
    run: () => emit('splitEditor'),
  },
  {
    id: 'toggle-zen',
    label: 'Workbench: Toggle Zen Mode',
    category: 'Actions',
    shortcut: '⌘K Z',
    run: () => emit('toggleZen'),
  },
  {
    id: 'toggle-ligatures',
    label: props.ligatures ? 'Editor: Disable Font Ligatures' : 'Editor: Enable Font Ligatures',
    category: 'Actions',
    run: () => emit('toggleLigatures'),
  },
  {
    id: 'share',
    label: 'Share & Embed Project...',
    category: 'Actions',
    run: () => emit('openShare'),
  },
]);

const activeModeLabel = computed(() => {
  const q = query.value.trim();
  if (q.startsWith('>')) return 'Commands';
  if (q.startsWith('@')) return 'Symbols';
  if (q.startsWith(':')) return 'Go to Line';
  return 'Files & Commands';
});

const items = computed<CommandAction[]>(() => {
  const q = query.value.trim();
  paletteEngine.setFiles(props.files);

  if (q.startsWith(':')) {
    const lineNum = Number.parseInt(q.slice(1), 10);
    if (!Number.isNaN(lineNum) && lineNum > 0) {
      return [
        {
          id: `goto:${lineNum}`,
          label: `Go to line ${lineNum}`,
          category: 'Line',
          run: () => {
            editorStore.setCursorPosition(lineNum, 1);
            workbench.toast.info(`Jumped to line ${lineNum}`);
          },
        },
      ];
    }
    return [];
  }

  const fileItems: CommandAction[] = props.files.map((path) => ({
    id: `file:${path}`,
    label: path,
    category: 'Files',
    filePath: path,
    run: () => emit('openFile', path),
  }));

  if (q.startsWith('>')) {
    const filter = q.slice(1).trim().toLowerCase();
    return filter
      ? allActions.value.filter((a) => a.label.toLowerCase().includes(filter))
      : allActions.value;
  }

  const all = [...allActions.value, ...fileItems];
  if (!q) return all;
  const lower = q.toLowerCase();
  return all.filter((item) => item.label.toLowerCase().includes(lower));
});

function execute(item: CommandAction) {
  item.run();
  emit('close');
}
</script>

<template>
  <DialogRoot :open="true" @update:open="(v) => { if (!v) emit('close'); }">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px]" />
      <DialogContent
        class="fixed left-1/2 top-[12vh] z-50 -translate-x-1/2 w-[calc(100vw-2rem)] max-w-[580px] rounded-2xl liquid-glass-strong overflow-hidden focus:outline-none"
      >
        <DialogTitle class="sr-only">Command Palette</DialogTitle>
        <div class="h-[1.5px] w-full prism-refraction-line" />
        <div class="flex items-center gap-2.5 px-4 h-12 border-b border-[var(--border-subtle)]">
          <Search class="w-4 h-4 text-[var(--text-muted)] shrink-0" />
          <input
            ref="inputRef"
            v-model="query"
            type="text"
            placeholder="Type file name, > for commands, :line to jump..."
            class="flex-1 bg-transparent text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          <span class="px-1.5 py-0.5 rounded bg-[var(--bg-surface)] text-[10px] font-mono text-[var(--text-muted)]">
            {{ activeModeLabel }}
          </span>
          <kbd class="px-1.5 py-0.5 rounded border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--text-muted)]">
            ESC
          </kbd>
        </div>

        <div class="max-h-[380px] overflow-y-auto p-2 space-y-0.5">
          <button
            v-for="item in items"
            :key="item.id"
            type="button"
            class="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-lg text-[13px] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors text-left"
            @click="execute(item)"
          >
            <span class="flex items-center gap-2.5 min-w-0">
              <SemanticFileIcon v-if="item.filePath" :path="item.filePath" class-name="w-4 h-4 shrink-0" />
              <FlaskConical v-else-if="item.id === 'run-tests'" class="w-4 h-4 text-[var(--sfc-test)] shrink-0" />
              <Sparkles v-else-if="item.id === 'format-doc' || item.id === 'organize-imports'" class="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
              <Layers v-else-if="item.id === 'templates-gallery'" class="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
              <Camera v-else-if="item.id === 'create-snapshot'" class="w-4 h-4 text-[var(--text-muted)] shrink-0" />
              <Download v-else-if="item.id === 'export-zip'" class="w-4 h-4 text-[var(--text-muted)] shrink-0" />
              <Wand2 v-else-if="item.id === 'migrate-setup' || item.id.startsWith('gen-')" class="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
              <Code2 v-else-if="item.id === 'sfc-inspector' || item.id === 'static-analysis'" class="w-4 h-4 text-[var(--sfc-script)] shrink-0" />
              <Settings v-else-if="item.id === 'open-settings'" class="w-4 h-4 text-[var(--text-muted)] shrink-0" />
              <Keyboard v-else-if="item.id === 'open-shortcuts'" class="w-4 h-4 text-[var(--text-muted)] shrink-0" />
              <Sun v-else-if="item.id === 'toggle-theme' && theme === 'dark'" class="w-4 h-4 text-[var(--sfc-style)] shrink-0" />
              <Moon v-else-if="item.id === 'toggle-theme'" class="w-4 h-4 text-[var(--sfc-script)] shrink-0" />
              <Columns2 v-else-if="item.id === 'split-editor'" class="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
              <Maximize2 v-else-if="item.id === 'toggle-zen' || item.id === 'toggle-presentation'" class="w-4 h-4 text-[var(--text-muted)] shrink-0" />
              <Type v-else-if="item.id === 'toggle-ligatures'" class="w-4 h-4 text-[var(--text-muted)] shrink-0" />
              <Share2 v-else class="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
              <span class="truncate" :class="item.filePath ? 'font-mono text-[12.5px]' : ''">{{ item.label }}</span>
            </span>
            <span v-if="item.shortcut" class="font-mono text-[11px] text-[var(--text-muted)] shrink-0">
              {{ item.shortcut }}
            </span>
          </button>

          <div v-if="items.length === 0" class="py-8 text-center text-[13px] text-[var(--text-muted)]">
            No matching files or commands
          </div>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
