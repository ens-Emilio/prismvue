<script setup lang="ts" generic="T extends string | number = string">
import { computed, useId } from 'vue';

export interface PvSelectOption<V extends string | number = string> {
  label: string;
  value: V;
  disabled?: boolean;
}

const props = withDefaults(
  defineProps<{
    modelValue: T;
    options: readonly PvSelectOption<T>[];
    label?: string;
    placeholder?: string;
    error?: string;
    disabled?: boolean;
    id?: string;
    ariaLabel?: string;
  }>(),
  {
    disabled: false,
  }
);

const emit = defineEmits<{
  'update:modelValue': [value: T];
  change: [value: T];
}>();

const generatedId = useId();
const selectId = computed(() => props.id ?? `pv-select-${generatedId}`);
const errorId = computed(() => `${selectId.value}-error`);

function onChange(event: Event) {
  const raw = (event.target as HTMLSelectElement).value;
  const matched = props.options.find((opt) => String(opt.value) === raw);
  const next = (matched ? matched.value : raw) as T;
  emit('update:modelValue', next);
  emit('change', next);
}
</script>

<template>
  <div class="flex flex-col gap-1.5 w-full">
    <label v-if="label" :for="selectId" class="text-xs font-medium text-[var(--text-secondary)]">
      {{ label }}
    </label>

    <div class="relative">
      <select
        :id="selectId"
        :value="String(modelValue)"
        :disabled="disabled"
        :aria-label="!label ? ariaLabel : undefined"
        :aria-invalid="error ? 'true' : undefined"
        :aria-describedby="error ? errorId : undefined"
        :class="[
          'w-full appearance-none h-[var(--pv-control-height-md,34px)] pl-2.5 pr-8 rounded-lg border transition-colors',
          'bg-[var(--bg-surface)] text-[var(--pv-font-size-ui,13px)] text-[var(--text-primary)]',
          'focus-visible:outline-none focus-visible:border-[var(--border-focus)] focus-visible:ring-2 focus-visible:ring-[var(--accent-primary-soft)]',
          error ? 'border-[var(--status-error)]' : 'border-[var(--border-strong)]',
          disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer',
        ]"
        @change="onChange"
      >
        <option v-if="placeholder" disabled value="">
          {{ placeholder }}
        </option>
        <option
          v-for="option in options"
          :key="String(option.value)"
          :value="String(option.value)"
          :disabled="option.disabled"
        >
          {{ option.label }}
        </option>
      </select>

      <svg
        viewBox="0 0 16 16"
        fill="none"
        aria-hidden="true"
        class="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[var(--text-muted)]"
      >
        <path d="M4.5 6.25L8 9.75L11.5 6.25" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </div>

    <p v-if="error" :id="errorId" role="alert" class="text-xs text-[var(--status-error)]">
      {{ error }}
    </p>
  </div>
</template>
