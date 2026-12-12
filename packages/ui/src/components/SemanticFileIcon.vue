<script setup lang="ts">
import { computed } from 'vue';

const props = withDefaults(
  defineProps<{
    path: string;
    language?: string;
    className?: string;
  }>(),
  {
    className: 'w-4 h-4 shrink-0',
  }
);

const kind = computed(() => {
  if (props.path.endsWith('.spec.ts') || props.path.endsWith('.test.ts')) return 'test';
  if (props.language === 'vue' || props.path.endsWith('.vue')) return 'vue';
  if (props.language === 'typescript' || props.path.endsWith('.ts')) return 'ts';
  if (props.language === 'css' || props.path.endsWith('.css')) return 'css';
  if (props.language === 'json' || props.path.endsWith('.json')) return 'json';
  return 'default';
});
</script>

<template>
  <!-- Test spec file -->
  <svg v-if="kind === 'test'" viewBox="0 0 16 16" fill="none" aria-hidden="true" :class="className">
    <path
      d="M6 2.5H10M6.75 2.5V6.2L3.8 12.2C3.55 12.7 3.92 13.25 4.48 13.25H11.52C12.08 13.25 12.45 12.7 12.2 12.2L9.25 6.2V2.5"
      stroke="var(--sfc-test)"
      stroke-width="1.35"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
    <path d="M5.4 10.25H10.6" stroke="var(--sfc-test)" stroke-width="1.2" stroke-linecap="round" />
  </svg>

  <!-- Vue SFC -->
  <svg v-else-if="kind === 'vue'" viewBox="0 0 16 16" fill="none" aria-hidden="true" :class="className">
    <path d="M8 2.25L13.75 12.75H2.25L8 2.25Z" stroke="var(--sfc-template)" stroke-width="1.35" stroke-linejoin="round" />
    <path d="M8 2.25L10.9 12.75" stroke="var(--sfc-script)" stroke-width="1.1" />
    <path d="M8 7.5L12.1 12.75" stroke="var(--sfc-style)" stroke-width="1" />
  </svg>

  <!-- TypeScript -->
  <svg v-else-if="kind === 'ts'" viewBox="0 0 16 16" fill="none" aria-hidden="true" :class="className">
    <rect x="2" y="2.5" width="12" height="11" rx="2" stroke="var(--sfc-script)" stroke-width="1.3" />
    <path
      d="M4.6 6.5H8M6.3 6.5V11M9.4 10.6C9.8 10.9 10.4 11.1 10.9 11.1C11.6 11.1 12 10.7 12 10.2C12 9.6 11.5 9.4 10.7 9.1C9.9 8.8 9.4 8.5 9.4 7.8C9.4 7.1 9.9 6.6 10.8 6.6C11.3 6.6 11.7 6.8 12 7"
      stroke="var(--sfc-script)"
      stroke-width="1.15"
      stroke-linecap="round"
    />
  </svg>

  <!-- CSS -->
  <svg v-else-if="kind === 'css'" viewBox="0 0 16 16" fill="none" aria-hidden="true" :class="className">
    <path d="M5.5 3.5C4.5 3.5 4.2 4.1 4.2 5V6.6C4.2 7.3 3.8 7.8 3.1 8C3.8 8.2 4.2 8.7 4.2 9.4V11C4.2 11.9 4.5 12.5 5.5 12.5" stroke="var(--sfc-style)" stroke-width="1.3" stroke-linecap="round" />
    <path d="M10.5 3.5C11.5 3.5 11.8 4.1 11.8 5V6.6C11.8 7.3 12.2 7.8 12.9 8C12.2 8.2 11.8 8.7 11.8 9.4V11C11.8 11.9 11.5 12.5 10.5 12.5" stroke="var(--sfc-style)" stroke-width="1.3" stroke-linecap="round" />
  </svg>

  <!-- JSON -->
  <svg v-else-if="kind === 'json'" viewBox="0 0 16 16" fill="none" aria-hidden="true" :class="className">
    <rect x="2.5" y="2.5" width="11" height="11" rx="2" stroke="var(--text-muted)" stroke-width="1.25" />
    <path d="M6 6L4.7 8L6 10M10 6L11.3 8L10 10" stroke="var(--text-muted)" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" />
  </svg>

  <!-- Default -->
  <svg v-else viewBox="0 0 16 16" fill="none" aria-hidden="true" :class="className">
    <path d="M4 2.5H9.5L12.5 5.5V13.5H4V2.5Z" stroke="var(--text-muted)" stroke-width="1.25" stroke-linejoin="round" />
  </svg>
</template>
