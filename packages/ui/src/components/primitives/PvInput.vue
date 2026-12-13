<script setup lang="ts">
import { computed, useId, useSlots } from 'vue';

const props = withDefaults(
  defineProps<{
    modelValue?: string;
    label?: string;
    placeholder?: string;
    error?: string;
    hint?: string;
    type?: string;
    disabled?: boolean;
    readonly?: boolean;
    required?: boolean;
    clearable?: boolean;
    id?: string;
    name?: string;
    autocomplete?: string;
    ariaLabel?: string;
  }>(),
  {
    modelValue: '',
    type: 'text',
    disabled: false,
    readonly: false,
    required: false,
    clearable: false,
  }
);

const emit = defineEmits<{
  'update:modelValue': [value: string];
  clear: [];
  focus: [event: FocusEvent];
  blur: [event: FocusEvent];
}>();

const slots = useSlots();
const generatedId = useId();
const inputId = computed(() => props.id ?? `pv-input-${generatedId}`);
const errorId = computed(() => `${inputId.value}-error`);
const hintId = computed(() => `${inputId.value}-hint`);

const describedBy = computed(() => {
  if (props.error) return errorId.value;
  if (props.hint) return hintId.value;
  return undefined;
});

const showClear = computed(
  () => props.clearable && !props.disabled && !props.readonly && props.modelValue.length > 0
);

function onInput(event: Event) {
  const target = event.target as HTMLInputElement;
  emit('update:modelValue', target.value);
}

function handleClear() {
  emit('update:modelValue', '');
  emit('clear');
}
</script>

<template>
  <div class="flex flex-col gap-1.5 w-full">
    <label
      v-if="label"
      :for="inputId"
      class="text-xs font-medium text-[var(--text-secondary)]"
    >
      {{ label }}
      <span v-if="required" class="text-[var(--status-error)]" aria-hidden="true">*</span>
    </label>

    <div
      :class="[
        'flex items-center gap-1.5 h-[var(--pv-control-height-md,34px)] px-2.5 rounded-lg border transition-colors',
        'bg-[var(--bg-surface)] text-[var(--text-primary)]',
        error
          ? 'border-[var(--status-error)] focus-within:ring-2 focus-within:ring-[var(--status-error)]/25'
          : 'border-[var(--border-strong)] focus-within:border-[var(--border-focus)] focus-within:ring-2 focus-within:ring-[var(--accent-primary-soft)]',
        disabled ? 'opacity-50 cursor-not-allowed' : '',
      ]"
    >
      <span v-if="slots.prefix" class="inline-flex items-center text-[var(--text-muted)] shrink-0">
        <slot name="prefix" />
      </span>

      <input
        :id="inputId"
        :name="name"
        :type="type"
        :value="modelValue"
        :placeholder="placeholder"
        :disabled="disabled"
        :readonly="readonly"
        :required="required"
        :autocomplete="autocomplete"
        :aria-label="!label ? ariaLabel : undefined"
        :aria-invalid="error ? 'true' : undefined"
        :aria-describedby="describedBy"
        class="w-full min-w-0 bg-transparent text-[var(--pv-font-size-ui,13px)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none disabled:cursor-not-allowed"
        @input="onInput"
        @focus="emit('focus', $event)"
        @blur="emit('blur', $event)"
      />

      <button
        v-if="showClear"
        type="button"
        aria-label="Clear input"
        class="inline-flex items-center justify-center w-5 h-5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-[var(--border-focus)]"
        @click="handleClear"
      >
        <svg viewBox="0 0 16 16" fill="none" class="w-3.5 h-3.5" aria-hidden="true">
          <path d="M4.5 4.5L11.5 11.5M11.5 4.5L4.5 11.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
        </svg>
      </button>

      <span v-if="slots.suffix" class="inline-flex items-center text-[var(--text-muted)] shrink-0">
        <slot name="suffix" />
      </span>
    </div>

    <p v-if="error" :id="errorId" role="alert" class="text-xs text-[var(--status-error)]">
      {{ error }}
    </p>
    <p v-else-if="hint" :id="hintId" class="text-xs text-[var(--text-muted)]">
      {{ hint }}
    </p>
  </div>
</template>
