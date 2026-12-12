<script setup lang="ts">
withDefaults(
  defineProps<{
    className?: string;
  }>(),
  {
    className: 'w-5 h-5',
  }
);
</script>

<template>
  <svg
    viewBox="0 0 24 24"
    fill="none"
    aria-hidden="true"
    :class="className"
  >
    <!-- Outer optical triangular prism -->
    <path
      d="M12 2.75L21.25 19.25H2.75L12 2.75Z"
      stroke="currentColor"
      stroke-width="1.6"
      stroke-linejoin="round"
    />
    <!-- Internal Vue V refraction facets -->
    <path
      d="M12 7.5L16.75 16.25H13.9L12 12.6L10.1 16.25H7.25L12 7.5Z"
      fill="var(--sfc-template)"
    />
    <!-- Refracted light beam facets -->
    <path
      d="M12 2.75L16.75 16.25"
      stroke="var(--sfc-script)"
      stroke-width="1.15"
      stroke-opacity="0.85"
    />
    <path
      d="M12 12.6L18.8 19.25"
      stroke="var(--sfc-style)"
      stroke-width="1.1"
      stroke-opacity="0.85"
    />
  </svg>
</template>
