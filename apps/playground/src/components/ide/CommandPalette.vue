<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { DialogRoot, DialogPortal, DialogOverlay, DialogContent, DialogTitle } from 'reka-ui';
import { Search, FlaskConical, Sun, Moon, Columns2, Share2, Maximize2, Type } from 'lucide-vue-next';
import { SemanticFileIcon } from '@prismvue/ui';

export interface CommandAction {
  id: string;
  label: string;
  category: 'Files' | 'Actions';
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

const query = ref('');
const inputRef = ref<HTMLInputElement | null>(null);

onMounted(() => {
  inputRef.value?.focus();
});

const items = computed<CommandAction[]>(() => {
  const fileItems: CommandAction[] = props.files.map((path) => ({
    id: `file:${path}`,
    label: path,
    category: 'Files',
    filePath: path,
    run: () => emit('openFile', path),
  }));

  const actionItems: CommandAction[] = [
    {
      id: 'run-tests',
      label: 'Vitest: Run Browser Test Suite',
      category: 'Actions',
      shortcut: '⇧⌘T',
      run: () => emit('runTests'),
    },
    {
      id: 'toggle-theme',
      label: props.theme === 'dark' ? 'Theme: Switch to Optical Lab (Light)' : 'Theme: Switch to Obsidian (Dark)',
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
  ];

  const all = [...actionItems, ...fileItems];
  const q = query.value.trim().toLowerCase();
  if (!q) return all;
  return all.filter((item) => item.label.toLowerCase().includes(q));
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
        class="fixed left-1/2 top-[14vh] z-50 -translate-x-1/2 w-[calc(100vw-2rem)] max-w-[540px] rounded-2xl liquid-glass-strong overflow-hidden focus:outline-none"
      >
        <DialogTitle class="sr-only">Command Palette</DialogTitle>
        <div class="h-[1.5px] w-full prism-refraction-line" />
        <div class="flex items-center gap-2.5 px-4 h-12 border-b border-[var(--border-subtle)]">
          <Search class="w-4 h-4 text-[var(--text-muted)] shrink-0" />
          <input
            ref="inputRef"
            v-model="query"
            type="text"
            placeholder="Jump to file or run a command..."
            class="flex-1 bg-transparent text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          <kbd class="px-1.5 py-0.5 rounded border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--text-muted)]">
            ESC
          </kbd>
        </div>

        <div class="max-h-[340px] overflow-y-auto p-2 space-y-0.5">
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
              <Sun v-else-if="item.id === 'toggle-theme' && theme === 'dark'" class="w-4 h-4 text-[var(--sfc-style)] shrink-0" />
              <Moon v-else-if="item.id === 'toggle-theme'" class="w-4 h-4 text-[var(--sfc-script)] shrink-0" />
              <Columns2 v-else-if="item.id === 'split-editor'" class="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
              <Maximize2 v-else-if="item.id === 'toggle-zen'" class="w-4 h-4 text-[var(--text-muted)] shrink-0" />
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
