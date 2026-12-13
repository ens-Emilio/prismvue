<script setup lang="ts">
import { computed } from 'vue';

export type PvButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type PvButtonSize = 'sm' | 'md' | 'lg';

const props = withDefaults(
  defineProps<{
    variant?: PvButtonVariant;
    size?: PvButtonSize;
    type?: 'button' | 'submit' | 'reset';
    loading?: boolean;
    disabled?: boolean;
    ariaLabel?: string;
    block?: boolean;
  }>(),
  {
    variant: 'primary',
    size: 'md',
    type: 'button',
    loading: false,
    disabled: false,
    block: false,
  }
);

const emit = defineEmits<{
  click: [event: MouseEvent];
}>();

const isDisabled = computed(() => props.disabled || props.loading);

const variantClasses = computed(() => {
  switch (props.variant) {
    case 'primary':
      return 'bg-[var(--accent-primary)] text-white hover:bg-[var(--accent-primary-hover)] border border-transparent shadow-xs';
    case 'secondary':
      return 'bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] border border-[var(--border-strong)]';
    case 'ghost':
      return 'bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] border border-transparent';
    case 'danger':
      return 'bg-[var(--status-error)] text-white hover:opacity-90 border border-transparent';
  }
});

const sizeClasses = computed(() => {
  switch (props.size) {
    case 'sm':
      return 'h-[var(--pv-control-height-sm,28px)] px-2.5 text-xs gap-1.5 rounded-md';
    case 'md':
      return 'h-[var(--pv-control-height-md,34px)] px-3.5 text-[var(--pv-font-size-ui,13px)] gap-2 rounded-lg';
    case 'lg':
      return 'h-[var(--pv-control-height-lg,42px)] px-4.5 text-sm gap-2 rounded-lg';
  }
});

function handleClick(event: MouseEvent) {
  if (isDisabled.value) {
    event.preventDefault();
    return;
  }
  emit('click', event);
}
</script>

<template>
  <button
    :type="type"
    :disabled="isDisabled"
    :aria-busy="loading ? 'true' : undefined"
    :aria-disabled="isDisabled ? 'true' : undefined"
    :aria-label="ariaLabel"
    :class="[
      'inline-flex items-center justify-center font-medium select-none transition-colors duration-150',
      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--border-focus)]',
      'disabled:opacity-50 disabled:cursor-not-allowed',
      block ? 'w-full' : '',
      variantClasses,
      sizeClasses,
    ]"
    @click="handleClick"
  >
    <svg
      v-if="loading"
      class="w-3.5 h-3.5 animate-spin shrink-0"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="8" cy="8" r="6" stroke="currentColor" stroke-opacity="0.25" stroke-width="2" />
      <path d="M14 8a6 6 0 0 0-6-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
    </svg>
    <slot />
  </button>
</template>
