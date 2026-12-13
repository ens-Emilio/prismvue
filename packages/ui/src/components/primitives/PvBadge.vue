<script setup lang="ts">
import { computed } from 'vue';

export type PvBadgeVariant = 'neutral' | 'info' | 'success' | 'warning' | 'error';
export type PvBadgeSize = 'sm' | 'md';

const props = withDefaults(
  defineProps<{
    variant?: PvBadgeVariant;
    size?: PvBadgeSize;
    dot?: boolean;
  }>(),
  {
    variant: 'neutral',
    size: 'md',
    dot: false,
  }
);

const variantClasses = computed(() => {
  switch (props.variant) {
    case 'neutral':
      return 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-strong)]';
    case 'info':
      return 'bg-[var(--sfc-script)]/15 text-[var(--sfc-script)] border-[var(--sfc-script)]/30';
    case 'success':
      return 'bg-[var(--status-success)]/15 text-[var(--status-success)] border-[var(--status-success)]/30';
    case 'warning':
      return 'bg-[var(--status-warn)]/15 text-[var(--status-warn)] border-[var(--status-warn)]/30';
    case 'error':
      return 'bg-[var(--status-error)]/15 text-[var(--status-error)] border-[var(--status-error)]/30';
  }
});

const dotColor = computed(() => {
  switch (props.variant) {
    case 'neutral':
      return 'bg-[var(--text-muted)]';
    case 'info':
      return 'bg-[var(--sfc-script)]';
    case 'success':
      return 'bg-[var(--status-success)]';
    case 'warning':
      return 'bg-[var(--status-warn)]';
    case 'error':
      return 'bg-[var(--status-error)]';
  }
});

const sizeClasses = computed(() =>
  props.size === 'sm' ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-xs'
);
</script>

<template>
  <span
    :class="[
      'inline-flex items-center gap-1.5 font-medium rounded-full border leading-none whitespace-nowrap tabular',
      variantClasses,
      sizeClasses,
    ]"
  >
    <span v-if="dot" :class="['w-1.5 h-1.5 rounded-full shrink-0', dotColor]" aria-hidden="true" />
    <slot />
  </span>
</template>
