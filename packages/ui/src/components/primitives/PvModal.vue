<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, useId, watch } from 'vue';

export type PvModalSize = 'sm' | 'md' | 'lg';

const props = withDefaults(
  defineProps<{
    open: boolean;
    title?: string;
    description?: string;
    size?: PvModalSize;
    closeOnBackdrop?: boolean;
    closeOnEscape?: boolean;
  }>(),
  {
    size: 'md',
    closeOnBackdrop: true,
    closeOnEscape: true,
  }
);

const emit = defineEmits<{
  'update:open': [value: boolean];
  close: [];
}>();

const dialogRef = ref<HTMLElement | null>(null);
const previousFocus = ref<HTMLElement | null>(null);
const baseId = useId();
const titleId = computed(() => `pv-modal-title-${baseId}`);
const descId = computed(() => `pv-modal-desc-${baseId}`);

const sizeClass = computed(() => {
  switch (props.size) {
    case 'sm':
      return 'max-w-sm';
    case 'md':
      return 'max-w-lg';
    case 'lg':
      return 'max-w-2xl';
  }
});

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

function closeModal() {
  emit('update:open', false);
  emit('close');
}

function handleBackdropClick() {
  if (props.closeOnBackdrop) {
    closeModal();
  }
}

function handleKeydown(event: KeyboardEvent) {
  if (!props.open) return;

  if (event.key === 'Escape' && props.closeOnEscape) {
    event.preventDefault();
    closeModal();
    return;
  }

  if (event.key === 'Tab' && dialogRef.value) {
    const focusables = Array.from(dialogRef.value.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
    if (focusables.length === 0) {
      event.preventDefault();
      dialogRef.value.focus();
      return;
    }

    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement as HTMLElement | null;

    if (event.shiftKey) {
      if (!active || active === first || !dialogRef.value.contains(active)) {
        event.preventDefault();
        last?.focus();
      }
    } else if (!active || active === last || !dialogRef.value.contains(active)) {
      event.preventDefault();
      first?.focus();
    }
  }
}

watch(
  () => props.open,
  async (isOpen) => {
    if (typeof document === 'undefined') return;
    if (isOpen) {
      previousFocus.value = document.activeElement as HTMLElement | null;
      document.addEventListener('keydown', handleKeydown);
      await nextTick();
      const firstFocusable = dialogRef.value?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
      (firstFocusable ?? dialogRef.value)?.focus();
    } else {
      document.removeEventListener('keydown', handleKeydown);
      previousFocus.value?.focus?.();
      previousFocus.value = null;
    }
  },
  { immediate: true }
);

onUnmounted(() => {
  if (typeof document !== 'undefined') {
    document.removeEventListener('keydown', handleKeydown);
  }
});
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs"
      @click.self="handleBackdropClick"
    >
      <div
        ref="dialogRef"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="title ? titleId : undefined"
        :aria-describedby="description ? descId : undefined"
        tabindex="-1"
        :class="[
          'liquid-glass-strong w-full rounded-xl p-5 text-[var(--text-primary)] focus:outline-none',
          sizeClass,
        ]"
      >
        <div v-if="title || $slots.header" class="flex items-start justify-between gap-3 mb-3">
          <div class="min-w-0">
            <slot name="header">
              <h2 :id="titleId" class="text-base font-semibold text-[var(--text-primary)]">
                {{ title }}
              </h2>
              <p v-if="description" :id="descId" class="mt-1 text-xs text-[var(--text-secondary)]">
                {{ description }}
              </p>
            </slot>
          </div>
          <button
            type="button"
            aria-label="Close dialog"
            class="inline-flex items-center justify-center w-7 h-7 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-[var(--border-focus)]"
            @click="closeModal"
          >
            <svg viewBox="0 0 16 16" fill="none" class="w-4 h-4" aria-hidden="true">
              <path d="M4.5 4.5L11.5 11.5M11.5 4.5L4.5 11.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
            </svg>
          </button>
        </div>

        <div class="text-sm text-[var(--text-secondary)]">
          <slot />
        </div>

        <div v-if="$slots.footer" class="mt-5 flex items-center justify-end gap-2">
          <slot name="footer" :close="closeModal" />
        </div>
      </div>
    </div>
  </Teleport>
</template>
