<script setup lang="ts">
import {
  PanelLeft,
  PanelRight,
  PanelBottom,
  Maximize2,
  RotateCcw,
  EyeOff,
  WrapText,
  Monitor,
} from 'lucide-vue-next';
import type {
  WorkbenchLayoutState,
  SidebarPosition,
  PanelPosition,
  PreviewPosition,
  LayoutPresetId,
} from '@/utils/workbenchLayout';
import type { BuiltinThemeId, UiDensity, Locale } from '@prismvue/ui';
import { useWorkbenchStore } from '@/stores/workbench';

defineProps<{
  layout: WorkbenchLayoutState;
}>();

const emit = defineEmits<{
  (e: 'update:sidebarPosition', pos: SidebarPosition): void;
  (e: 'update:panelPosition', pos: PanelPosition): void;
  (e: 'update:previewPosition', pos: PreviewPosition): void;
  (e: 'toggleZen'): void;
  (e: 'toggleWordWrap'): void;
  (e: 'applyPreset', preset: LayoutPresetId): void;
  (e: 'reset'): void;
  (e: 'close'): void;
}>();

const workbench = useWorkbenchStore();
const densities: UiDensity[] = ['compact', 'comfortable', 'spacious'];
const locales: Array<{ id: Locale; label: string }> = [
  { id: 'en', label: 'EN' },
  { id: 'pt-BR', label: 'PT-BR' },
  { id: 'es', label: 'ES' },
];
</script>

<template>
  <div
    role="dialog"
    aria-label="Customize workbench layout"
    class="w-[330px] rounded-xl liquid-glass-strong p-3.5 text-[12px] text-[var(--text-primary)] z-50 max-h-[80vh] overflow-y-auto"
  >
    <div class="flex items-center justify-between pb-2.5 mb-3 border-b border-[var(--border-subtle)]">
      <span class="font-semibold text-[13px]">Workbench &amp; Appearance</span>
      <button
        type="button"
        class="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
        @click="emit('reset')"
      >
        <RotateCcw class="w-3 h-3" />
        <span>Reset</span>
      </button>
    </div>

    <div class="space-y-3.5">
      <!-- F202: 7 Built-in Themes -->
      <div>
        <p class="text-[11px] font-mono text-[var(--text-muted)] mb-1.5">Theme (7 Presets)</p>
        <div class="grid grid-cols-2 gap-1">
          <button
            v-for="t in workbench.availableThemes"
            :key="t.id"
            type="button"
            class="h-7 px-2 rounded-md border text-left truncate text-[11px] font-medium transition-colors"
            :class="
              workbench.theme === t.id
                ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            "
            @click="workbench.applyTheme(t.id as BuiltinThemeId)"
          >
            {{ t.name }}
          </button>
        </div>
      </div>

      <!-- F224: UI Density & F219: Locale -->
      <div class="grid grid-cols-2 gap-2">
        <div>
          <p class="text-[11px] font-mono text-[var(--text-muted)] mb-1.5">Density</p>
          <div class="grid grid-cols-3 gap-0.5 p-0.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
            <button
              v-for="d in densities"
              :key="d"
              type="button"
              class="h-6 rounded text-[10px] capitalize font-medium"
              :class="
                workbench.density === d
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)]'
              "
              @click="workbench.applyDensity(d)"
            >
              {{ d.slice(0, 4) }}
            </button>
          </div>
        </div>
        <div>
          <p class="text-[11px] font-mono text-[var(--text-muted)] mb-1.5">Language</p>
          <div class="grid grid-cols-3 gap-0.5 p-0.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
            <button
              v-for="loc in locales"
              :key="loc.id"
              type="button"
              class="h-6 rounded text-[10px] font-medium"
              :class="
                workbench.locale === loc.id
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)]'
              "
              @click="workbench.applyLocale(loc.id)"
            >
              {{ loc.label }}
            </button>
          </div>
        </div>
      </div>

      <!-- Primary Sidebar -->
      <div>
        <p class="text-[11px] font-mono text-[var(--text-muted)] mb-1.5">Primary Sidebar</p>
        <div class="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
          <button
            type="button"
            class="h-7 rounded-md inline-flex items-center justify-center gap-1.5 font-medium transition-colors"
            :class="
              layout.sidebarPosition === 'left'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            "
            @click="emit('update:sidebarPosition', 'left')"
          >
            <PanelLeft class="w-3.5 h-3.5" />
            <span>Left</span>
          </button>
          <button
            type="button"
            class="h-7 rounded-md inline-flex items-center justify-center gap-1.5 font-medium transition-colors"
            :class="
              layout.sidebarPosition === 'right'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            "
            @click="emit('update:sidebarPosition', 'right')"
          >
            <PanelRight class="w-3.5 h-3.5" />
            <span>Right</span>
          </button>
        </div>
      </div>

      <!-- Preview Placement -->
      <div>
        <p class="text-[11px] font-mono text-[var(--text-muted)] mb-1.5">Live Preview</p>
        <div class="grid grid-cols-4 gap-1 p-0.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
          <button
            v-for="opt in (['right', 'left', 'bottom', 'hidden'] as PreviewPosition[])"
            :key="opt"
            type="button"
            class="h-7 rounded-md inline-flex items-center justify-center gap-1 capitalize font-medium transition-colors"
            :class="
              layout.previewPosition === opt
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            "
            @click="emit('update:previewPosition', opt)"
          >
            <EyeOff v-if="opt === 'hidden'" class="w-3 h-3" />
            <span>{{ opt }}</span>
          </button>
        </div>
      </div>

      <!-- Inspector Panel -->
      <div>
        <p class="text-[11px] font-mono text-[var(--text-muted)] mb-1.5">Technical Inspector</p>
        <div class="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
          <button
            v-for="opt in (['bottom', 'left', 'right'] as PanelPosition[])"
            :key="opt"
            type="button"
            class="h-7 rounded-md inline-flex items-center justify-center gap-1 capitalize font-medium transition-colors"
            :class="
              layout.panelPosition === opt
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            "
            @click="emit('update:panelPosition', opt)"
          >
            <PanelBottom v-if="opt === 'bottom'" class="w-3 h-3" />
            <PanelLeft v-else-if="opt === 'left'" class="w-3 h-3" />
            <PanelRight v-else class="w-3 h-3" />
            <span>{{ opt }}</span>
          </button>
        </div>
      </div>

      <!-- Quick Toggles -->
      <div class="pt-2.5 border-t border-[var(--border-subtle)] grid grid-cols-3 gap-1.5">
        <button
          type="button"
          class="h-8 rounded-lg border inline-flex items-center justify-center gap-1 font-medium transition-colors text-[11px]"
          :class="
            layout.zenMode
              ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          "
          @click="emit('toggleZen')"
        >
          <Maximize2 class="w-3 h-3" />
          <span>Zen</span>
        </button>
        <button
          type="button"
          class="h-8 rounded-lg border inline-flex items-center justify-center gap-1 font-medium transition-colors text-[11px]"
          :class="
            layout.wordWrap
              ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          "
          @click="emit('toggleWordWrap')"
        >
          <WrapText class="w-3 h-3" />
          <span>Wrap</span>
        </button>
        <button
          type="button"
          class="h-8 rounded-lg border inline-flex items-center justify-center gap-1 font-medium transition-colors text-[11px]"
          :class="
            workbench.presentationMode
              ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          "
          @click="workbench.togglePresentationMode()"
        >
          <Monitor class="w-3 h-3" />
          <span>Present</span>
        </button>
      </div>
    </div>
  </div>
</template>
