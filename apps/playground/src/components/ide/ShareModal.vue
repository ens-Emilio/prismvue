<script setup lang="ts">
import { ref, computed } from 'vue';
import { DialogRoot, DialogPortal, DialogOverlay, DialogContent, DialogTitle, DialogClose } from 'reka-ui';
import { X, Copy, Check, Link2, Code2, Package } from 'lucide-vue-next';

const props = defineProps<{
  projectId: string;
  projectTitle: string;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
}>();

const tab = ref<'link' | 'iframe' | 'sdk'>('link');
const copied = ref(false);

const origin = typeof window !== 'undefined' ? window.location.origin : 'https://prismvue.dev';

const shareUrl = computed(() => `${origin}/play/${props.projectId}`);

const iframeCode = computed(
  () => `<iframe
  src="${origin}/embed/${props.projectId}?theme=auto&view=split"
  title="${props.projectTitle}"
  style="width:100%;height:520px;border:0;border-radius:12px;overflow:hidden;"
  allow="clipboard-read; clipboard-write"
  sandbox="allow-scripts allow-same-origin allow-forms allow-modals"
></iframe>`
);

const sdkCode = computed(
  () => `import { mountEmbed } from '@prismvue/embed-sdk'

mountEmbed('#prismvue-embed', {
  projectId: '${props.projectId}',
  theme: 'auto',
  view: 'split',
  tokens: {
    '--pv-accent': '#10B981',
    '--pv-radius': '12px',
  },
})`
);

const activeSnippet = computed(() => {
  if (tab.value === 'link') return shareUrl.value;
  if (tab.value === 'iframe') return iframeCode.value;
  return sdkCode.value;
});

function handleCopy() {
  navigator.clipboard?.writeText(activeSnippet.value).catch(() => {});
  copied.value = true;
  setTimeout(() => (copied.value = false), 1800);
}
</script>

<template>
  <DialogRoot :open="true" @update:open="(v) => { if (!v) emit('close'); }">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px]" />
      <DialogContent
        class="fixed left-1/2 top-1/2 z-50 -translate-x-1/2 -translate-y-1/2 w-[calc(100vw-2rem)] max-w-[540px] rounded-2xl liquid-glass-strong overflow-hidden focus:outline-none"
      >
        <div class="h-[1.5px] w-full prism-refraction-line" />

        <div class="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
          <div>
            <DialogTitle class="text-[16px] font-bold text-[var(--text-primary)]">Share &amp; Embed</DialogTitle>
            <p class="text-[12px] text-[var(--text-muted)]">{{ projectTitle }}</p>
          </div>
          <DialogClose
            aria-label="Close share dialog"
            class="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            <X class="w-4 h-4" />
          </DialogClose>
        </div>

        <div class="p-5 space-y-4">
          <div class="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[12px]">
            <button
              type="button"
              class="h-8 rounded-lg inline-flex items-center justify-center gap-1.5 font-medium transition-colors"
              :class="
                tab === 'link'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              "
              @click="tab = 'link'"
            >
              <Link2 class="w-3.5 h-3.5" />
              <span>Direct Link</span>
            </button>
            <button
              type="button"
              class="h-8 rounded-lg inline-flex items-center justify-center gap-1.5 font-medium transition-colors"
              :class="
                tab === 'iframe'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              "
              @click="tab = 'iframe'"
            >
              <Code2 class="w-3.5 h-3.5" />
              <span>HTML &lt;iframe&gt;</span>
            </button>
            <button
              type="button"
              class="h-8 rounded-lg inline-flex items-center justify-center gap-1.5 font-medium transition-colors"
              :class="
                tab === 'sdk'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              "
              @click="tab = 'sdk'"
            >
              <Package class="w-3.5 h-3.5" />
              <span>Embed SDK</span>
            </button>
          </div>

          <pre class="p-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] font-mono text-[12px] leading-relaxed text-[var(--text-primary)] overflow-x-auto whitespace-pre-wrap break-all">{{ activeSnippet }}</pre>

          <div class="flex items-center justify-end gap-2">
            <DialogClose
              class="h-9 px-4 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[13px] font-medium text-[var(--text-primary)]"
            >
              Done
            </DialogClose>
            <button
              type="button"
              class="h-9 px-4 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white text-[13px] font-semibold inline-flex items-center gap-1.5"
              @click="handleCopy"
            >
              <Check v-if="copied" class="w-3.5 h-3.5" />
              <Copy v-else class="w-3.5 h-3.5" />
              <span>{{ copied ? 'Copied' : 'Copy Snippet' }}</span>
            </button>
          </div>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
