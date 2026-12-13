<script setup lang="ts">
import { ref, computed } from 'vue';
import { DialogRoot, DialogPortal, DialogOverlay, DialogContent, DialogTitle, DialogClose } from 'reka-ui';
import { X, Copy, Check, Link2, Code2, Package, Bug, Download, Globe } from 'lucide-vue-next';
import { generateEmbedCode, buildStatelessEmbedUrl } from '@prismvue/embed-sdk';
import { useWorkbenchStore } from '@/stores/workbench';

const props = defineProps<{
  projectId: string;
  projectTitle: string;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
}>();

const workbench = useWorkbenchStore();
const tab = ref<'link' | 'stateless' | 'iframe' | 'vue' | 'sdk' | 'repro'>('link');
const copied = ref(false);
const githubUrl = ref('');
const importing = ref(false);

const origin = typeof window !== 'undefined' ? window.location.origin : 'https://prismvue.dev';

const shareUrl = computed(() => `${origin}/play/${props.projectId}`);

const statelessUrl = computed(() =>
  buildStatelessEmbedUrl(
    {
      title: props.projectTitle,
      files: workbench.getPlainFiles(),
    },
    `${origin}/embed/${props.projectId}`
  )
);

const iframeCode = computed(() =>
  generateEmbedCode({
    format: 'iframe',
    projectId: props.projectId,
    baseUrl: origin,
    title: props.projectTitle,
    params: { theme: 'auto', view: 'split' },
  })
);

const vueComponentCode = computed(() =>
  generateEmbedCode({
    format: 'vue',
    projectId: props.projectId,
    baseUrl: origin,
    title: props.projectTitle,
    params: { theme: 'auto', view: 'split' },
  })
);

const sdkCode = computed(() =>
  generateEmbedCode({
    format: 'sdk',
    projectId: props.projectId,
    baseUrl: origin,
    title: props.projectTitle,
    params: { theme: 'auto', view: 'split' },
  })
);

const reproMarkdown = computed(() => workbench.generateReproReport());

const activeSnippet = computed(() => {
  switch (tab.value) {
    case 'link':
      return shareUrl.value;
    case 'stateless':
      return statelessUrl.value;
    case 'iframe':
      return iframeCode.value;
    case 'vue':
      return vueComponentCode.value;
    case 'sdk':
      return sdkCode.value;
    case 'repro':
      return reproMarkdown.value;
  }
});

function handleCopy() {
  navigator.clipboard?.writeText(activeSnippet.value).catch(() => {});
  copied.value = true;
  setTimeout(() => (copied.value = false), 1800);
}

async function handleGitHubImport() {
  const url = githubUrl.value.trim();
  if (!url) return;
  importing.value = true;
  try {
    if (url.includes('gist.github.com')) {
      await workbench.importGitHubGist(url);
    } else {
      await workbench.importGitHubRepo(url);
    }
    githubUrl.value = '';
    emit('close');
  } finally {
    importing.value = false;
  }
}
</script>

<template>
  <DialogRoot :open="true" @update:open="(v) => { if (!v) emit('close'); }">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px]" />
      <DialogContent
        class="fixed left-1/2 top-1/2 z-50 -translate-x-1/2 -translate-y-1/2 w-[calc(100vw-2rem)] max-w-[600px] rounded-2xl liquid-glass-strong overflow-hidden focus:outline-none"
      >
        <div class="h-[1.5px] w-full prism-refraction-line" />

        <div class="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
          <div>
            <DialogTitle class="text-[16px] font-bold text-[var(--text-primary)]">
              Share, Embed &amp; Transfer
            </DialogTitle>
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
          <div class="grid grid-cols-6 gap-1 p-1 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[11px]">
            <button
              v-for="item in [
                { id: 'link', label: 'Link', icon: Link2 },
                { id: 'stateless', label: 'URL Hash', icon: Globe },
                { id: 'iframe', label: 'iframe', icon: Code2 },
                { id: 'vue', label: 'Vue', icon: Code2 },
                { id: 'sdk', label: 'SDK', icon: Package },
                { id: 'repro', label: 'Repro', icon: Bug },
              ]"
              :key="item.id"
              type="button"
              class="h-8 rounded-lg inline-flex items-center justify-center gap-1 font-medium transition-colors"
              :class="
                tab === item.id
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              "
              @click="tab = item.id as typeof tab"
            >
              <component :is="item.icon" class="w-3 h-3" />
              <span>{{ item.label }}</span>
            </button>
          </div>

          <pre class="max-h-[200px] p-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] font-mono text-[11.5px] leading-relaxed text-[var(--text-primary)] overflow-auto whitespace-pre-wrap break-all">{{ activeSnippet }}</pre>

          <!-- F032 & F033: Import from GitHub / Gist -->
          <div class="pt-2 border-t border-[var(--border-subtle)] space-y-2">
            <label class="block text-[11px] font-mono text-[var(--text-muted)]">
              Import from GitHub Repo or Gist URL
            </label>
            <div class="flex gap-2">
              <input
                v-model="githubUrl"
                type="url"
                placeholder="https://github.com/owner/repo or https://gist.github.com/..."
                class="flex-1 h-8 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[12px] text-[var(--text-primary)]"
              />
              <button
                type="button"
                :disabled="importing || !githubUrl.trim()"
                class="h-8 px-3 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[12px] font-medium disabled:opacity-50"
                @click="handleGitHubImport"
              >
                {{ importing ? 'Importing...' : 'Import' }}
              </button>
            </div>
          </div>

          <div class="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              class="h-9 px-3.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[12.5px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5"
              @click="workbench.downloadProjectZip()"
            >
              <Download class="w-3.5 h-3.5" />
              <span>Export .zip</span>
            </button>

            <div class="flex items-center gap-2">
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
                <span>{{ copied ? 'Copied' : 'Copy' }}</span>
              </button>
            </div>
          </div>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
