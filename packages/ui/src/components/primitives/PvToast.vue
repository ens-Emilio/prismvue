<script setup lang="ts">
import { computed } from 'vue';
import { useToast, type ToastItem, type ToastVariant } from '../../composables/useToast';

export type PvToastPosition = 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';

const props = withDefaults(
  defineProps<{
    items?: readonly ToastItem[];
    position?: PvToastPosition;
  }>(),
  {
    position: 'bottom-right',
  }
);

const toastApi = useToast();
const visibleToasts = computed(() => props.items ?? toastApi.toasts.value);

const positionClasses = computed(() => {
  switch (props.position) {
    case 'bottom-right':
      return 'bottom-4 right-4 items-end';
    case 'bottom-left':
      return 'bottom-4 left-4 items-start';
    case 'top-right':
      return 'top-4 right-4 items-end';
    case 'top-left':
      return 'top-4 left-4 items-start';
  }
});

function accentBorder(variant: ToastVariant): string {
  switch (variant) {
    case 'success':
      return 'border-l-[var(--status-success)]';
    case 'warning':
      return 'border-l-[var(--status-warn)]';
    case 'error':
      return 'border-l-[var(--status-error)]';
    default:
      return 'border-l-[var(--sfc-script)]';
  }
}

function onActionClick(toastId: string, actionIndex: number) {
  void toastApi.triggerAction(toastId, actionIndex);
}
</script>

<template>
  <div
    aria-label="Notifications"
    :class="['fixed z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none', positionClasses]"
  >
    <div
      v-for="item in visibleToasts"
      :key="item.id"
      :role="item.variant === 'error' ? 'alert' : 'status'"
      :aria-live="item.variant === 'error' ? 'assertive' : 'polite'"
      :class="[
        'liquid-glass-strong pointer-events-auto w-full rounded-lg border-l-4 p-3 text-[var(--text-primary)]',
        accentBorder(item.variant),
      ]"
    >
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0 flex-1">
          <p class="text-xs font-semibold text-[var(--text-primary)]">
            {{ item.title }}
          </p>
          <p v-if="item.description" class="mt-0.5 text-xs text-[var(--text-secondary)]">
            {{ item.description }}
          </p>
        </div>

        <button
          v-if="item.dismissible"
          type="button"
          aria-label="Dismiss notification"
          class="inline-flex items-center justify-center w-6 h-6 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-[var(--border-focus)]"
          @click="toastApi.dismiss(item.id)"
        >
          <svg viewBox="0 0 16 16" fill="none" class="w-3.5 h-3.5" aria-hidden="true">
            <path d="M4.5 4.5L11.5 11.5M11.5 4.5L4.5 11.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
          </svg>
        </button>
      </div>

      <div v-if="item.actions.length > 0" class="mt-2 flex flex-wrap items-center gap-1.5">
        <button
          v-for="(action, idx) in item.actions"
          :key="`${item.id}-act-${idx}`"
          type="button"
          class="px-2 py-1 text-[11px] font-medium rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-[var(--border-focus)]"
          @click="onActionClick(item.id, idx)"
        >
          {{ action.label }}
        </button>
      </div>
    </div>
  </div>
</template>
