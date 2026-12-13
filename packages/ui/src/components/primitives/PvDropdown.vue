<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, useId } from 'vue';
import { useRovingTabindex } from '../../composables/useA11y';

export interface PvDropdownItem {
  id: string;
  label: string;
  shortcut?: string;
  disabled?: boolean;
  danger?: boolean;
}

const props = withDefaults(
  defineProps<{
    items: readonly PvDropdownItem[];
    align?: 'left' | 'right';
    label?: string;
  }>(),
  {
    align: 'left',
    label: 'Menu',
  }
);

const emit = defineEmits<{
  select: [item: PvDropdownItem];
}>();

const open = ref(false);
const rootRef = ref<HTMLElement | null>(null);
const triggerRef = ref<HTMLElement | null>(null);
const itemRefs = ref<HTMLButtonElement[]>([]);
const menuId = `pv-dropdown-${useId()}`;

const roving = useRovingTabindex({
  count: () => props.items.length,
  orientation: 'vertical',
  loop: true,
});

async function openMenu(initialIndex = 0) {
  open.value = true;
  roving.setActiveIndex(initialIndex);
  await nextTick();
  itemRefs.value[roving.activeIndex.value]?.focus();
}

function closeMenu(restoreFocus = false) {
  open.value = false;
  if (restoreFocus) {
    triggerRef.value?.focus();
  }
}

function toggleMenu() {
  if (open.value) closeMenu();
  else void openMenu(0);
}

function selectItem(item: PvDropdownItem) {
  if (item.disabled) return;
  emit('select', item);
  closeMenu(true);
}

function handleTriggerKeydown(event: KeyboardEvent) {
  if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    void openMenu(0);
  } else if (event.key === 'ArrowUp') {
    event.preventDefault();
    void openMenu(Math.max(0, props.items.length - 1));
  } else if (event.key === 'Escape' && open.value) {
    event.preventDefault();
    closeMenu(true);
  }
}

function handleMenuKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault();
    closeMenu(true);
    return;
  }
  const prev = roving.activeIndex.value;
  const next = roving.onKeydown(event);
  if (next !== prev) {
    itemRefs.value[next]?.focus();
  }
}

function handleOutsideClick(event: MouseEvent) {
  if (!open.value || !rootRef.value) return;
  if (!rootRef.value.contains(event.target as Node)) {
    closeMenu(false);
  }
}

onMounted(() => {
  document.addEventListener('mousedown', handleOutsideClick);
});

onUnmounted(() => {
  document.removeEventListener('mousedown', handleOutsideClick);
});
</script>

<template>
  <div ref="rootRef" class="relative inline-block">
    <div
      ref="triggerRef"
      role="button"
      tabindex="0"
      aria-haspopup="menu"
      :aria-expanded="open ? 'true' : 'false'"
      :aria-controls="menuId"
      :aria-label="label"
      class="inline-flex items-center focus-visible:outline-2 focus-visible:outline-[var(--border-focus)] rounded-md"
      @click="toggleMenu"
      @keydown="handleTriggerKeydown"
    >
      <slot name="trigger" :open="open">
        <span class="px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-primary)]">
          {{ label }}
        </span>
      </slot>
    </div>

    <div
      v-if="open"
      :id="menuId"
      role="menu"
      :aria-label="label"
      :class="[
        'liquid-glass-strong absolute z-50 mt-1.5 min-w-44 rounded-lg p-1 shadow-lg',
        align === 'right' ? 'right-0' : 'left-0',
      ]"
      @keydown="handleMenuKeydown"
    >
      <button
        v-for="(item, index) in items"
        :key="item.id"
        ref="itemRefs"
        type="button"
        role="menuitem"
        :disabled="item.disabled"
        :tabindex="roving.getTabIndex(index)"
        :class="[
          'w-full flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-md text-xs text-left transition-colors',
          'focus-visible:outline-none focus-visible:bg-[var(--bg-hover)] hover:bg-[var(--bg-hover)]',
          item.danger ? 'text-[var(--status-error)]' : 'text-[var(--text-primary)]',
          item.disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer',
        ]"
        @click="selectItem(item)"
      >
        <span class="truncate">{{ item.label }}</span>
        <kbd v-if="item.shortcut" class="text-[10px] font-mono text-[var(--text-muted)] shrink-0">
          {{ item.shortcut }}
        </kbd>
      </button>
    </div>
  </div>
</template>
