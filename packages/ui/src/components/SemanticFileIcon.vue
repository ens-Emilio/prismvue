<script setup lang="ts">
import { computed } from 'vue';
import { resolveFileIconKind } from './fileIconKind';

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

const kind = computed(() => resolveFileIconKind(props.path, props.language));
</script>

<template>
  <!-- Vitest Test (.test.ts / .spec.ts) -->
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

  <!-- Pinia Store -->
  <svg v-else-if="kind === 'pinia'" viewBox="0 0 16 16" fill="none" aria-hidden="true" :class="className">
    <path d="M8 2.2L6.6 5H9.4L8 2.2Z" stroke="#10B981" stroke-width="1.2" stroke-linejoin="round" />
    <path d="M5.8 3.2L6.8 5M10.2 3.2L9.2 5" stroke="#10B981" stroke-width="1.1" stroke-linecap="round" />
    <rect x="4.6" y="5.3" width="6.8" height="8.2" rx="3.2" stroke="#FACC15" stroke-width="1.3" />
    <path d="M6.2 8.2H9.8M6.2 10.6H9.8" stroke="#FACC15" stroke-width="1" stroke-linecap="round" />
  </svg>

  <!-- Tailwind Config -->
  <svg v-else-if="kind === 'tailwind'" viewBox="0 0 16 16" fill="none" aria-hidden="true" :class="className">
    <path
      d="M4.5 6.8C5.1 5.2 6.2 4.5 7.7 4.5C9.7 4.5 10.2 5.9 11.4 6.1C12.2 6.2 12.9 5.9 13.5 5.2C12.9 6.8 11.8 7.5 10.3 7.5C8.3 7.5 7.8 6.1 6.6 5.9C5.8 5.8 5.1 6.1 4.5 6.8Z"
      stroke="#38BDF8"
      stroke-width="1.2"
      stroke-linejoin="round"
    />
    <path
      d="M2.5 10.8C3.1 9.2 4.2 8.5 5.7 8.5C7.7 8.5 8.2 9.9 9.4 10.1C10.2 10.2 10.9 9.9 11.5 9.2C10.9 10.8 9.8 11.5 8.3 11.5C6.3 11.5 5.8 10.1 4.6 9.9C3.8 9.8 3.1 10.1 2.5 10.8Z"
      stroke="#38BDF8"
      stroke-width="1.2"
      stroke-linejoin="round"
    />
  </svg>

  <!-- Vue SFC -->
  <svg v-else-if="kind === 'vue'" viewBox="0 0 16 16" fill="none" aria-hidden="true" :class="className">
    <path d="M8 2.25L13.75 12.75H2.25L8 2.25Z" stroke="var(--sfc-template)" stroke-width="1.35" stroke-linejoin="round" />
    <path d="M8 2.25L10.9 12.75" stroke="var(--sfc-script)" stroke-width="1.1" />
    <path d="M8 7.5L12.1 12.75" stroke="var(--sfc-style)" stroke-width="1" />
  </svg>

  <!-- TSX -->
  <svg v-else-if="kind === 'tsx'" viewBox="0 0 16 16" fill="none" aria-hidden="true" :class="className">
    <rect x="2" y="2.5" width="12" height="11" rx="2" stroke="#38BDF8" stroke-width="1.3" />
    <path d="M4.2 6.4H7.2M5.7 6.4V10.8M9 6.5L11.8 10.7M11.8 6.5L9 10.7" stroke="#38BDF8" stroke-width="1.15" stroke-linecap="round" />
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

  <!-- JSX -->
  <svg v-else-if="kind === 'jsx'" viewBox="0 0 16 16" fill="none" aria-hidden="true" :class="className">
    <rect x="2" y="2.5" width="12" height="11" rx="2" stroke="#F59E0B" stroke-width="1.3" />
    <path d="M6.4 6.4V9.8C6.4 10.5 5.9 10.9 5.2 10.9C4.7 10.9 4.4 10.7 4.2 10.4M9 6.5L11.8 10.7M11.8 6.5L9 10.7" stroke="#F59E0B" stroke-width="1.15" stroke-linecap="round" />
  </svg>

  <!-- JavaScript -->
  <svg v-else-if="kind === 'js'" viewBox="0 0 16 16" fill="none" aria-hidden="true" :class="className">
    <rect x="2" y="2.5" width="12" height="11" rx="2" stroke="#FACC15" stroke-width="1.3" />
    <path
      d="M6.5 6.4V9.8C6.5 10.5 6 11 5.2 11C4.7 11 4.4 10.8 4.1 10.5M9.3 10.6C9.7 10.9 10.3 11.1 10.8 11.1C11.5 11.1 11.9 10.7 11.9 10.2C11.9 9.6 11.4 9.4 10.6 9.1C9.8 8.8 9.3 8.5 9.3 7.8C9.3 7.1 9.8 6.6 10.7 6.6C11.2 6.6 11.6 6.8 11.9 7"
      stroke="#FACC15"
      stroke-width="1.15"
      stroke-linecap="round"
    />
  </svg>

  <!-- SCSS / Sass -->
  <svg v-else-if="kind === 'scss'" viewBox="0 0 16 16" fill="none" aria-hidden="true" :class="className">
    <path d="M5.5 3.5C4.5 3.5 4.2 4.1 4.2 5V6.6C4.2 7.3 3.8 7.8 3.1 8C3.8 8.2 4.2 8.7 4.2 9.4V11C4.2 11.9 4.5 12.5 5.5 12.5" stroke="#EC4899" stroke-width="1.3" stroke-linecap="round" />
    <path d="M10.5 3.5C11.5 3.5 11.8 4.1 11.8 5V6.6C11.8 7.3 12.2 7.8 12.9 8C12.2 8.2 11.8 8.7 11.8 9.4V11C11.8 11.9 11.5 12.5 10.5 12.5" stroke="#EC4899" stroke-width="1.3" stroke-linecap="round" />
    <circle cx="8" cy="8" r="1.2" fill="#EC4899" />
  </svg>

  <!-- CSS -->
  <svg v-else-if="kind === 'css'" viewBox="0 0 16 16" fill="none" aria-hidden="true" :class="className">
    <path d="M5.5 3.5C4.5 3.5 4.2 4.1 4.2 5V6.6C4.2 7.3 3.8 7.8 3.1 8C3.8 8.2 4.2 8.7 4.2 9.4V11C4.2 11.9 4.5 12.5 5.5 12.5" stroke="var(--sfc-style)" stroke-width="1.3" stroke-linecap="round" />
    <path d="M10.5 3.5C11.5 3.5 11.8 4.1 11.8 5V6.6C11.8 7.3 12.2 7.8 12.9 8C12.2 8.2 11.8 8.7 11.8 9.4V11C11.8 11.9 11.5 12.5 10.5 12.5" stroke="var(--sfc-style)" stroke-width="1.3" stroke-linecap="round" />
  </svg>

  <!-- HTML -->
  <svg v-else-if="kind === 'html'" viewBox="0 0 16 16" fill="none" aria-hidden="true" :class="className">
    <path d="M5.2 5L2.4 8L5.2 11M10.8 5L13.6 8L10.8 11M8.8 4.2L7.2 11.8" stroke="#F97316" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" />
  </svg>

  <!-- Markdown -->
  <svg v-else-if="kind === 'markdown'" viewBox="0 0 16 16" fill="none" aria-hidden="true" :class="className">
    <rect x="2" y="3.2" width="12" height="9.6" rx="1.8" stroke="#60A5FA" stroke-width="1.25" />
    <path d="M4.2 10.2V5.8L6.2 8.2L8.2 5.8V10.2M11 6V10M9.8 8.8L11 10.2L12.2 8.8" stroke="#60A5FA" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round" />
  </svg>

  <!-- SVG -->
  <svg v-else-if="kind === 'svg'" viewBox="0 0 16 16" fill="none" aria-hidden="true" :class="className">
    <circle cx="8" cy="8" r="5.5" stroke="#F59E0B" stroke-width="1.25" />
    <path d="M8 2.5L12.5 11H3.5L8 2.5Z" stroke="#F59E0B" stroke-width="1.15" stroke-linejoin="round" />
  </svg>

  <!-- Environment (.env) -->
  <svg v-else-if="kind === 'env'" viewBox="0 0 16 16" fill="none" aria-hidden="true" :class="className">
    <circle cx="8" cy="8" r="2.2" stroke="#EAB308" stroke-width="1.25" />
    <path
      d="M8 2.3V4M8 12V13.7M2.3 8H4M12 8H13.7M4 4L5.2 5.2M10.8 10.8L12 12M12 4L10.8 5.2M5.2 10.8L4 12"
      stroke="#EAB308"
      stroke-width="1.2"
      stroke-linecap="round"
    />
  </svg>

  <!-- Git (.gitignore) -->
  <svg v-else-if="kind === 'git'" viewBox="0 0 16 16" fill="none" aria-hidden="true" :class="className">
    <circle cx="5" cy="4.2" r="1.5" stroke="#F97316" stroke-width="1.25" />
    <circle cx="11" cy="4.2" r="1.5" stroke="#F97316" stroke-width="1.25" />
    <circle cx="5" cy="11.8" r="1.5" stroke="#F97316" stroke-width="1.25" />
    <path d="M5 5.7V10.3M11 5.7C11 8 8.8 8.3 5 8.3" stroke="#F97316" stroke-width="1.25" stroke-linecap="round" />
  </svg>

  <!-- Image (.png / .webp / etc.) -->
  <svg v-else-if="kind === 'image'" viewBox="0 0 16 16" fill="none" aria-hidden="true" :class="className">
    <rect x="2.2" y="2.8" width="11.6" height="10.4" rx="1.8" stroke="#A78BFA" stroke-width="1.25" />
    <circle cx="5.8" cy="6.1" r="1.1" fill="#A78BFA" />
    <path d="M3.2 11.4L6.4 8.2L8.9 10.5L10.8 8.8L13 11.4" stroke="#A78BFA" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" />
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
