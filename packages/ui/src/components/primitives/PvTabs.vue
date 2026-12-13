<script setup lang="ts" generic="T extends string = string">
import { computed, ref, useId, watch } from 'vue';
import { useRovingTabindex } from '../../composables/useA11y';

export interface PvTabItem<V extends string = string> {
  id: V;
  label: string;
  disabled?: boolean;
  badge?: string | number;
}

const props = withDefaults(
  defineProps<{
    tabs: readonly PvTabItem<T>[];
    modelValue: T;
    ariaLabel?: string;
  }>(),
  {
    ariaLabel: 'Tabs',
  }
);

const emit = defineEmits<{
  'update:modelValue': [value: T];
  change: [value: T];
}>();

const baseId = useId();
const tabButtons = ref<HTMLButtonElement[]>([]);

const activeTabIndex = computed(() =>
  Math.max(
    0,
    props.tabs.findIndex((t) => t.id === props.modelValue)
  )
);

const roving = useRovingTabindex({
  count: () => props.tabs.length,
  initialIndex: activeTabIndex.value,
  orientation: 'horizontal',
  loop: true,
});

watch(activeTabIndex, (idx) => {
  roving.activeIndex.value = idx;
});

function selectTab(tab: PvTabItem<T>, index: number) {
  if (tab.disabled) return;
  roving.setActiveIndex(index);
  emit('update:modelValue', tab.id);
  emit('change', tab.id);
}

function handleKeydown(event: KeyboardEvent) {
  const prev = roving.activeIndex.value;
  const nextIndex = roving.onKeydown(event);
  if (nextIndex !== prev) {
    const target = props.tabs[nextIndex];
    if (target && !target.disabled) {
      emit('update:modelValue', target.id);
      emit('change', target.id);
    }
    tabButtons.value[nextIndex]?.focus();
  }
}

function tabDomId(id: string) {
  return `pv-tab-${baseId}-${id}`;
}

function panelDomId(id: string) {
  return `pv-panel-${baseId}-${id}`;
}
</script>

<template>
  <div class="flex flex-col w-full">
    <div
      role="tablist"
      :aria-label="ariaLabel"
      class="flex items-center gap-1 border-b border-[var(--border-subtle)]"
      @keydown="handleKeydown"
    >
      <button
        v-for="(tab, index) in tabs"
        :key="tab.id"
        :id="tabDomId(tab.id)"
        ref="tabButtons"
        type="button"
        role="tab"
        :aria-selected="tab.id === modelValue ? 'true' : 'false'"
        :aria-controls="panelDomId(tab.id)"
        :disabled="tab.disabled"
        :tabindex="roving.getTabIndex(index)"
        :class="[
          'inline-flex items-center gap-1.5 px-3 h-[var(--pv-control-height-md,34px)] text-xs font-medium border-b-2 -mb-px transition-colors',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--border-focus)]',
          tab.id === modelValue
            ? 'border-[var(--accent-primary)] text-[var(--text-primary)]'
            : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]',
          tab.disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer',
        ]"
        @click="selectTab(tab, index)"
      >
        <span>{{ tab.label }}</span>
        <span
          v-if="tab.badge !== undefined"
          class="px-1.5 py-0.5 text-[10px] rounded-full bg-[var(--bg-hover)] text-[var(--text-secondary)] tabular"
        >
          {{ tab.badge }}
        </span>
      </button>
    </div>

    <div
      v-if="$slots.default"
      :id="panelDomId(modelValue)"
      role="tabpanel"
      :aria-labelledby="tabDomId(modelValue)"
      tabindex="0"
      class="pt-3 focus:outline-none"
    >
      <slot :active-tab="modelValue" />
    </div>
  </div>
</template>
