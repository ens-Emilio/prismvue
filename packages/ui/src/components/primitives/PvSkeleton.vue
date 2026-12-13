<script setup lang="ts">
import { computed } from 'vue';

export type PvSkeletonVariant = 'text' | 'rect' | 'circle' | 'progress';

const props = withDefaults(
  defineProps<{
    variant?: PvSkeletonVariant;
    width?: string;
    height?: string;
    lines?: number;
    /** Progress value from 0 to 100. Omit for indeterminate progress bar. */
    progress?: number;
    ariaLabel?: string;
  }>(),
  {
    variant: 'rect',
    lines: 1,
    ariaLabel: 'Loading',
  }
);

const clampedProgress = computed(() => {
  if (props.progress === undefined) return undefined;
  return Math.min(100, Math.max(0, props.progress));
});
</script>

<template>
  <!-- Thin progress bar without layout shift (F223) -->
  <div
    v-if="variant === 'progress'"
    role="progressbar"
    :aria-label="ariaLabel"
    :aria-valuemin="0"
    :aria-valuemax="100"
    :aria-valuenow="clampedProgress"
    aria-busy="true"
    class="relative w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]"
    :style="{ height: height ?? '2px', contain: 'layout style' }"
  >
    <div
      v-if="clampedProgress !== undefined"
      class="h-full bg-[var(--accent-primary)] transition-[width] duration-150"
      :style="{ width: `${clampedProgress}%` }"
    />
    <div
      v-else
      class="h-full w-1/2 bg-[var(--accent-primary)]"
      style="animation: pv-progress-indeterminate 1.2s ease-in-out infinite;"
    />
  </div>

  <!-- Multi-line text skeleton -->
  <div
    v-else-if="variant === 'text'"
    role="status"
    :aria-label="ariaLabel"
    aria-busy="true"
    class="flex flex-col gap-2 w-full"
    style="contain: layout style;"
  >
    <span
      v-for="idx in Math.max(1, lines)"
      :key="idx"
      class="pv-skeleton-shimmer block rounded"
      :style="{
        width: idx === lines && lines > 1 ? '72%' : (width ?? '100%'),
        height: height ?? '12px',
      }"
    />
  </div>

  <!-- Circle skeleton -->
  <span
    v-else-if="variant === 'circle'"
    role="status"
    :aria-label="ariaLabel"
    aria-busy="true"
    class="pv-skeleton-shimmer inline-block rounded-full shrink-0"
    :style="{
      width: width ?? '32px',
      height: height ?? width ?? '32px',
      contain: 'layout style',
    }"
  />

  <!-- Rect skeleton -->
  <span
    v-else
    role="status"
    :aria-label="ariaLabel"
    aria-busy="true"
    class="pv-skeleton-shimmer block rounded-lg"
    :style="{
      width: width ?? '100%',
      height: height ?? '48px',
      contain: 'layout style',
    }"
  />
</template>
