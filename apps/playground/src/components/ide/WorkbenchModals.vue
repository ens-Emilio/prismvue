<script setup lang="ts">
import { ref, computed } from 'vue';
import { DialogRoot, DialogPortal, DialogOverlay, DialogContent, DialogTitle, DialogClose } from 'reka-ui';
import { X, Search, Sparkles, Keyboard, Settings, Code2, Layers, Download } from 'lucide-vue-next';
import { PvToast } from '@prismvue/ui';
import type { BuiltinThemeId, UiDensity, Locale } from '@prismvue/ui';
import type { KeymapMode } from '@prismvue/editor-core';
import { useWorkbenchStore } from '@/stores/workbench';
import { useEditorStore } from '@/stores/editor';

const workbench = useWorkbenchStore();
const editorStore = useEditorStore();

// Templates Gallery state
const templateQuery = ref('');
const templateCategory = ref<string>('all');
const templateCategories = ['all', 'core', 'ui-kit', 'animation', 'forms'];

const filteredTemplates = computed(() =>
  workbench.searchTemplates(
    templateQuery.value,
    templateCategory.value === 'all' ? undefined : (templateCategory.value as any)
  )
);

// Settings state
const settingsTab = ref<'ui' | 'json'>('ui');
const settingsJsonText = ref('');
const settingsJsonError = ref('');

function openJsonSettings() {
  settingsTab.value = 'json';
  settingsJsonText.value = workbench.settingsManager.toJson();
  settingsJsonError.value = '';
}

function saveJsonSettings() {
  const res = workbench.settingsManager.applyJson(settingsJsonText.value);
  if (!res.ok) {
    settingsJsonError.value = res.errors.join('; ') || 'Invalid JSON';
  } else {
    settingsJsonError.value = '';
    workbench.toast.success('Settings JSON applied');
  }
}

// SFC Inspector state
const sfcTab = ref<'js' | 'template' | 'css' | 'ssr'>('js');
const sfcInspection = computed(() => {
  if (!workbench.showSfcInspectorModal) return null;
  return workbench.getActiveSfcInspection();
});

const sfcOutput = computed(() => {
  const info = sfcInspection.value;
  if (!info) return '// Open a .vue file to inspect compiled SFC output.';
  switch (sfcTab.value) {
    case 'js':
      return info.js || '// No <script> block';
    case 'template':
      return info.template || '// No <template> block';
    case 'css':
      return info.css || '/* No <style> block */';
    case 'ssr':
      return info.ssr || '// No SSR render output';
  }
});

// Shortcuts grouped by category
const shortcutsByCategory = computed(() => {
  const map = new Map<string, Array<(typeof workbench.SHORTCUT_CHEATSHEET)[number]>>();
  for (const item of workbench.SHORTCUT_CHEATSHEET) {
    const list = map.get(item.category) ?? [];
    list.push(item);
    map.set(item.category, list);
  }
  return Array.from(map.entries());
});

function exportCurrentTemplate() {
  const tpl = workbench.exportWorkspaceAsCustomTemplate(
    { files: workbench.getPlainFiles(), dependencies: { vue: '^3.5.0' } },
    { name: 'My Custom Vue Template', description: 'Exported from PrismVue', tags: ['custom'] }
  );
  const blob = new Blob([JSON.stringify(tpl, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'prismvue-template.json';
  a.click();
  URL.revokeObjectURL(url);
  workbench.toast.success('Custom template JSON exported');
}
</script>

<template>
  <!-- F213: Global Toast Queue -->
  <PvToast />

  <!-- F226–F231: Templates Gallery Modal -->
  <DialogRoot
    v-if="workbench.showTemplatesModal"
    :open="true"
    @update:open="(v) => { if (!v) workbench.showTemplatesModal = false; }"
  >
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px]" />
      <DialogContent
        class="fixed left-1/2 top-1/2 z-50 -translate-x-1/2 -translate-y-1/2 w-[calc(100vw-2rem)] max-w-[780px] max-h-[82vh] flex flex-col rounded-2xl liquid-glass-strong overflow-hidden focus:outline-none"
      >
        <div class="h-[1.5px] w-full prism-refraction-line" />
        <div class="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
          <div class="flex items-center gap-2">
            <Layers class="w-4 h-4 text-[var(--accent-primary)]" />
            <DialogTitle class="text-[16px] font-bold text-[var(--text-primary)]">
              Vue Templates Gallery
            </DialogTitle>
          </div>
          <div class="flex items-center gap-2">
            <button
              type="button"
              class="h-8 px-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[12px] inline-flex items-center gap-1.5 hover:bg-[var(--bg-hover)]"
              @click="exportCurrentTemplate"
            >
              <Download class="w-3.5 h-3.5" />
              <span>Export Current as Template</span>
            </button>
            <DialogClose class="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--bg-hover)]">
              <X class="w-4 h-4" />
            </DialogClose>
          </div>
        </div>

        <div class="p-4 border-b border-[var(--border-subtle)] flex flex-wrap items-center gap-2">
          <div class="flex-1 min-w-[200px] flex items-center gap-2 px-3 h-9 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
            <Search class="w-3.5 h-3.5 text-[var(--text-muted)]" />
            <input
              v-model="templateQuery"
              type="text"
              placeholder="Search PrimeVue, Vuetify, Tailwind, TresJS, Pinia..."
              class="flex-1 bg-transparent text-[13px] text-[var(--text-primary)] focus:outline-none"
            />
          </div>
          <div class="flex items-center gap-1">
            <button
              v-for="cat in templateCategories"
              :key="cat"
              type="button"
              class="h-8 px-2.5 rounded-lg text-[11.5px] capitalize font-medium border transition-colors"
              :class="
                templateCategory === cat
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
              "
              @click="templateCategory = cat"
            >
              {{ cat }}
            </button>
          </div>
        </div>

        <div class="p-4 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            v-for="tpl in filteredTemplates"
            :key="tpl.id"
            type="button"
            class="p-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--accent-primary)] text-left transition-colors flex flex-col gap-2"
            @click="workbench.applyTemplate(tpl)"
          >
            <div class="flex items-center justify-between gap-2">
              <span class="font-semibold text-[13.5px] text-[var(--text-primary)]">{{ tpl.name }}</span>
              <span class="px-2 py-0.5 rounded-full text-[10px] font-mono bg-[var(--bg-canvas)] text-[var(--text-muted)]">
                {{ tpl.category }}
              </span>
            </div>
            <p class="text-[12px] text-[var(--text-secondary)] line-clamp-2">{{ tpl.description }}</p>
            <div class="flex flex-wrap gap-1 mt-auto pt-1">
              <span
                v-for="tag in tpl.tags.slice(0, 4)"
                :key="tag"
                class="px-1.5 py-0.5 rounded bg-[var(--bg-canvas)] font-mono text-[10px] text-[var(--text-muted)]"
              >
                #{{ tag }}
              </span>
            </div>
          </button>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>

  <!-- F212 & F245: Settings Modal (UI + JSON) -->
  <DialogRoot
    v-if="workbench.showSettingsModal"
    :open="true"
    @update:open="(v) => { if (!v) workbench.showSettingsModal = false; }"
  >
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px]" />
      <DialogContent
        class="fixed left-1/2 top-1/2 z-50 -translate-x-1/2 -translate-y-1/2 w-[calc(100vw-2rem)] max-w-[620px] max-h-[82vh] flex flex-col rounded-2xl liquid-glass-strong overflow-hidden focus:outline-none"
      >
        <div class="h-[1.5px] w-full prism-refraction-line" />
        <div class="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
          <div class="flex items-center gap-2">
            <Settings class="w-4 h-4 text-[var(--accent-primary)]" />
            <DialogTitle class="text-[16px] font-bold text-[var(--text-primary)]">
              IDE Settings
            </DialogTitle>
          </div>
          <div class="flex items-center gap-2">
            <button
              type="button"
              class="h-7 px-2.5 rounded-md text-[11.5px] border"
              :class="settingsTab === 'ui' ? 'border-[var(--accent-primary)] text-[var(--accent-primary)]' : 'border-[var(--border-subtle)] text-[var(--text-muted)]'"
              @click="settingsTab = 'ui'"
            >
              UI
            </button>
            <button
              type="button"
              class="h-7 px-2.5 rounded-md text-[11.5px] border font-mono"
              :class="settingsTab === 'json' ? 'border-[var(--accent-primary)] text-[var(--accent-primary)]' : 'border-[var(--border-subtle)] text-[var(--text-muted)]'"
              @click="openJsonSettings"
            >
              settings.json
            </button>
            <DialogClose class="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--bg-hover)]">
              <X class="w-4 h-4" />
            </DialogClose>
          </div>
        </div>

        <div v-if="settingsTab === 'ui'" class="p-5 overflow-y-auto space-y-4 text-[13px]">
          <div class="grid grid-cols-2 gap-4">
            <label class="space-y-1">
              <span class="text-[11.5px] font-mono text-[var(--text-muted)]">Theme</span>
              <select
                :value="workbench.theme"
                class="w-full h-9 px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
                @change="workbench.applyTheme(($event.target as HTMLSelectElement).value as BuiltinThemeId)"
              >
                <option v-for="t in workbench.availableThemes" :key="t.id" :value="t.id">{{ t.name }}</option>
              </select>
            </label>

            <label class="space-y-1">
              <span class="text-[11.5px] font-mono text-[var(--text-muted)]">Keymap Mode</span>
              <select
                :value="editorStore.config.keymapMode || 'default'"
                class="w-full h-9 px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
                @change="editorStore.setKeymapMode(($event.target as HTMLSelectElement).value as KeymapMode)"
              >
                <option value="default">Default (VS Code)</option>
                <option value="vim">Vim</option>
                <option value="emacs">Emacs</option>
              </select>
            </label>

            <label class="space-y-1">
              <span class="text-[11.5px] font-mono text-[var(--text-muted)]">UI Density</span>
              <select
                :value="workbench.density"
                class="w-full h-9 px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
                @change="workbench.applyDensity(($event.target as HTMLSelectElement).value as UiDensity)"
              >
                <option value="compact">Compact</option>
                <option value="comfortable">Comfortable</option>
                <option value="spacious">Spacious</option>
              </select>
            </label>

            <label class="space-y-1">
              <span class="text-[11.5px] font-mono text-[var(--text-muted)]">Language</span>
              <select
                :value="workbench.locale"
                class="w-full h-9 px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
                @change="workbench.applyLocale(($event.target as HTMLSelectElement).value as Locale)"
              >
                <option value="en">English</option>
                <option value="pt-BR">Português (BR)</option>
                <option value="es">Español</option>
              </select>
            </label>

            <label class="space-y-1">
              <span class="text-[11.5px] font-mono text-[var(--text-muted)]">Font Size (px)</span>
              <input
                type="number"
                min="11"
                max="24"
                :value="editorStore.config.fontSize || 14"
                class="w-full h-9 px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
                @change="editorStore.updateConfig({ fontSize: Number(($event.target as HTMLInputElement).value) })"
              />
            </label>

            <label class="space-y-1">
              <span class="text-[11.5px] font-mono text-[var(--text-muted)]">Tab Size</span>
              <select
                :value="editorStore.config.tabSize || 2"
                class="w-full h-9 px-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
                @change="editorStore.updateConfig({ tabSize: Number(($event.target as HTMLSelectElement).value) })"
              >
                <option :value="2">2 spaces</option>
                <option :value="4">4 spaces</option>
              </select>
            </label>
          </div>

          <div class="pt-2 border-t border-[var(--border-subtle)] flex flex-wrap gap-4">
            <label class="inline-flex items-center gap-2 cursor-pointer">
              <input v-model="workbench.loopGuardEnabled" type="checkbox" />
              <span>Infinite Loop Guard (F236)</span>
            </label>
            <label class="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                :checked="editorStore.config.enableMinimap"
                @change="editorStore.updateConfig({ enableMinimap: ($event.target as HTMLInputElement).checked })"
              />
              <span>Editor Minimap (F014)</span>
            </label>
          </div>
        </div>

        <div v-else class="p-5 flex flex-col gap-3">
          <textarea
            v-model="settingsJsonText"
            rows="12"
            class="w-full p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] font-mono text-[12px] text-[var(--text-primary)]"
          />
          <p v-if="settingsJsonError" class="text-[12px] text-red-400">{{ settingsJsonError }}</p>
          <div class="flex justify-end">
            <button
              type="button"
              class="h-8 px-4 rounded-lg bg-[var(--accent-primary)] text-white text-[12.5px] font-semibold"
              @click="saveJsonSettings"
            >
              Apply JSON
            </button>
          </div>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>

  <!-- F221: Keyboard Shortcuts Cheat Sheet Modal -->
  <DialogRoot
    v-if="workbench.showShortcutsModal"
    :open="true"
    @update:open="(v) => { if (!v) workbench.showShortcutsModal = false; }"
  >
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px]" />
      <DialogContent
        class="fixed left-1/2 top-1/2 z-50 -translate-x-1/2 -translate-y-1/2 w-[calc(100vw-2rem)] max-w-[600px] max-h-[80vh] flex flex-col rounded-2xl liquid-glass-strong overflow-hidden focus:outline-none"
      >
        <div class="h-[1.5px] w-full prism-refraction-line" />
        <div class="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
          <div class="flex items-center gap-2">
            <Keyboard class="w-4 h-4 text-[var(--accent-primary)]" />
            <DialogTitle class="text-[16px] font-bold text-[var(--text-primary)]">
              Keyboard Shortcuts
            </DialogTitle>
          </div>
          <DialogClose class="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--bg-hover)]">
            <X class="w-4 h-4" />
          </DialogClose>
        </div>
        <div class="p-5 overflow-y-auto space-y-4">
          <div v-for="[cat, list] in shortcutsByCategory" :key="cat" class="space-y-1.5">
            <h3 class="text-[11px] font-mono uppercase tracking-wider text-[var(--text-muted)]">{{ cat }}</h3>
            <div
              v-for="sc in list"
              :key="sc.id"
              class="flex items-center justify-between py-1.5 px-2.5 rounded-lg bg-[var(--bg-canvas)] text-[12.5px]"
            >
              <span>{{ sc.label }}</span>
              <kbd class="px-2 py-0.5 rounded border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--accent-primary)]">
                {{ sc.keys }}
              </kbd>
            </div>
          </div>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>

  <!-- F073: Compiled SFC Inspector Modal -->
  <DialogRoot
    v-if="workbench.showSfcInspectorModal"
    :open="true"
    @update:open="(v) => { if (!v) workbench.showSfcInspectorModal = false; }"
  >
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px]" />
      <DialogContent
        class="fixed left-1/2 top-1/2 z-50 -translate-x-1/2 -translate-y-1/2 w-[calc(100vw-2rem)] max-w-[740px] max-h-[82vh] flex flex-col rounded-2xl liquid-glass-strong overflow-hidden focus:outline-none"
      >
        <div class="h-[1.5px] w-full prism-refraction-line" />
        <div class="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
          <div class="flex items-center gap-2">
            <Code2 class="w-4 h-4 text-[var(--sfc-script)]" />
            <DialogTitle class="text-[16px] font-bold text-[var(--text-primary)]">
              Compiled SFC Inspector
            </DialogTitle>
          </div>
          <div class="flex items-center gap-1.5">
            <button
              v-for="tabId in (['js', 'template', 'css', 'ssr'] as const)"
              :key="tabId"
              type="button"
              class="h-7 px-2.5 rounded-md font-mono text-[11px] uppercase border"
              :class="sfcTab === tabId ? 'border-[var(--accent-primary)] text-[var(--accent-primary)]' : 'border-[var(--border-subtle)] text-[var(--text-muted)]'"
              @click="sfcTab = tabId"
            >
              {{ tabId }}
            </button>
            <DialogClose class="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--bg-hover)]">
              <X class="w-4 h-4" />
            </DialogClose>
          </div>
        </div>
        <pre class="p-4 overflow-auto font-mono text-[12px] leading-relaxed text-[var(--text-primary)] bg-[var(--bg-canvas)] flex-1">{{ sfcOutput }}</pre>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>

  <!-- F220: Onboarding Tour Toast Card -->
  <div
    v-if="workbench.showOnboarding"
    class="fixed bottom-12 right-5 z-50 w-[340px] rounded-xl liquid-glass-strong border border-[var(--border-strong)] p-4 shadow-xl space-y-2"
  >
    <div class="flex items-center justify-between">
      <span class="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[var(--accent-primary)]">
        <Sparkles class="w-3.5 h-3.5" />
        <span>Quick Tour ({{ workbench.onboardingTour.getCurrentIndex() + 1 }}/{{ workbench.onboardingTour.getTotalSteps() }})</span>
      </span>
      <button
        type="button"
        class="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
        @click="workbench.showOnboarding = false"
      >
        Skip
      </button>
    </div>
    <p class="text-[13px] font-semibold text-[var(--text-primary)]">
      {{ workbench.onboardingTour.getCurrentStep()?.title }}
    </p>
    <p class="text-[12px] text-[var(--text-secondary)]">
      {{ workbench.onboardingTour.getCurrentStep()?.description }}
    </p>
    <div class="flex justify-end gap-2 pt-1">
      <button
        type="button"
        class="h-7 px-3 rounded-md bg-[var(--accent-primary)] text-white text-[11.5px] font-semibold"
        @click="
          workbench.onboardingTour.next();
          if (workbench.onboardingTour.isCompleted()) workbench.showOnboarding = false;
        "
      >
        {{ workbench.onboardingTour.getCurrentIndex() >= workbench.onboardingTour.getTotalSteps() - 1 ? 'Finish' : 'Next' }}
      </button>
    </div>
  </div>
</template>
