<script setup lang="ts">
import { computed, onUnmounted, ref, useId } from 'vue';

export type PvTooltipPlacement = 'top' | 'bottom' | 'left' | 'right';

const props = withDefaults(
  defineProps<{
    text: string;
    placement?: PvTooltipPlacement;
    delay?: number;
    disabled?: boolean;
  }>(),
  {
    placement: 'top',
    delay: 150,
    disabled: false,
  }
);

const visible = ref(false);
const tooltipId = `pv-tooltip-${useId()}`;
let timer: ReturnType<typeof setTimeout> | null = null;

const placementClasses = computed(() => {
  switch (props.placement) {
    case 'top':
      return 'bottom-full left-1/2 -translate-x-1/2 mb-1.5';
    case 'bottom':
      return 'top-full left-1/2 -translate-x-1/2 mt-1.5';
    case 'left':
      return 'right-full top-1/2 -translate-y-1/2 mr-1.5';
    case 'right':
      return 'left-full top-1/2 -translate-y-1/2 ml-1.5';
  }
});

function show() {
  if (props.disabled || !props.text) return;
  if (timer) clearTimeout(timer);
  if (props.delay <= 0) {
    visible.value = true;
    return;
  }
  timer = setTimeout(() => {
    visible.value = true;
  }, props.delay);
}

function hide() {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  visible.value = false;
}

onUnmounted(() => {
  if (timer) clearTimeout(timer);
});
</script>

<template>
  <span
    class="relative inline-flex items-center"
    :aria-describedby="visible ? tooltipId : undefined"
    @mouseenter="show"
    @mouseleave="hide"
    @focusin="show"
    @focusout="hide"
    @keydown.escape="hide"
  >
    <slot />
    <span
      v-if="visible"
      :id="tooltipId"
      role="tooltip"
      :class="[
        'pointer-events-none absolute z-50 whitespace-nowrap px-2 py-1 text-xs font-medium rounded-md shadow-md',
        'bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-strong)]',
        placementClasses,
      ]"
    >
      {{ text }}
    </span>
  </span>
</template>
