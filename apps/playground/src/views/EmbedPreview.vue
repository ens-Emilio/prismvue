<template>
  <div class="embed-preview">
    <header class="embed-header" v-show="config.showToolbar">
      <div class="embed-title">
        <span class="embed-icon" aria-hidden="true">🔷</span>
        <span>{{ projectTitle }}</span>
      </div>
      <div class="embed-actions">
        <button class="btn btn-ghost" @click="openInPlayground" aria-label="Open in PrismVue" title="Open in PrismVue">
          <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
            <polyline points="15 3 21 3 21 9"/>
            <line x1="10" y1="14" x2="21" y2="3"/>
          </svg>
        </button>
      </div>
    </header>
    <div class="embed-container">
      <iframe 
        ref="previewFrame"
        class="embed-preview-frame"
        :src="previewUrl"
        :title="projectTitle"
        style="width: 100%; height: 100%; border: none;"
        allow="clipboard-read; clipboard-write"
        sandbox="allow-scripts allow-same-origin allow-forms allow-modals"
      ></iframe>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, watch, computed, nextTick } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useFileSystemStore } from '@/stores/fileSystem';
import { useRuntimeStore } from '@/stores/runtime';

const route = useRoute();
const router = useRouter();
const fileSystem = useFileSystemStore();
const runtime = useRuntimeStore();

const previewFrame = ref<HTMLIFrameElement | null>(null);
const projectTitle = ref('Vue Project');
const isReady = ref(false);

const config = {
  theme: 'auto' as 'light' | 'dark' | 'auto',
  view: 'split' as 'editor' | 'preview' | 'split' | 'tests',
  autorun: 'none' as 'none' | 'tests' | 'preview',
  readonly: false,
  showToolbar: true,
};

const previewUrl = computed(() => {
  const projectId = route.params.id as string;
  const params = new URLSearchParams();
  params.set('theme', config.theme);
  params.set('view', config.view);
  params.set('autorun', config.autorun);
  params.set('readonly', String(config.readonly));
  params.set('showToolbar', String(config.showToolbar));
  return `/preview/${projectId}?${params.toString()}`;
});

const sdk = {
  on: (event: string, callback: (data: any) => void) => {
    const handler = (e: MessageEvent) => {
      if (e.data.type === event) {
        callback(e.data.payload);
      }
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  },
  off: (event: string, callback: (data: any) => void) => {
    // Handled by returning cleanup function from on()
  },
  injectFiles: (files: Record<string, string>) => {
    previewFrame.value?.contentWindow?.postMessage({
      type: 'embed:injectFiles',
      payload: files,
    }, '*');
  },
  getFile: async (path: string) => {
    return new Promise((resolve) => {
      const channel = new MessageChannel();
      channel.port1.onmessage = (e) => resolve(e.data.content);
      previewFrame.value?.contentWindow?.postMessage({
        type: 'embed:getFile',
        payload: { path },
      }, '*', [channel.port2]);
    });
  },
  setTheme: (theme: string) => {
    config.theme = theme as any;
    previewFrame.value?.contentWindow?.postMessage({
      type: 'embed:setTheme',
      payload: { theme },
    }, '*');
  },
  setView: (view: string) => {
    config.view = view as any;
    previewFrame.value?.contentWindow?.postMessage({
      type: 'embed:setView',
      payload: { view },
    }, '*');
  },
  runTests: () => {
    previewFrame.value?.contentWindow?.postMessage({
      type: 'embed:runTests',
    }, '*');
  },
  build: () => {
    previewFrame.value?.contentWindow?.postMessage({
      type: 'embed:build',
    }, '*');
  },
  destroy: () => {
    previewFrame.value?.contentWindow?.postMessage({
      type: 'embed:destroy',
    }, '*');
  },
};

(window as any).__PRISMVUE_EMBED_SDK__ = sdk;

const openInPlayground = () => {
  window.open(`/play/${route.params.id}`, '_blank', 'noopener');
};

onMounted(async () => {
  window.addEventListener('message', handleMessage);
  
  // Load project if needed
  const projectId = route.params.id as string;
  if (projectId && !fileSystem.currentProject) {
    await fileSystem.loadProject(projectId);
  }
  
  if (fileSystem.currentProject) {
    projectTitle.value = fileSystem.currentProject.title;
  }
  
  // Notify parent that embed is ready
  window.parent.postMessage({
    type: 'embed:ready',
    project: { title: projectTitle.value, id: projectId },
  }, '*');
});

const handleMessage = (event: MessageEvent) => {
  if (event.source !== previewFrame.value?.contentWindow && event.source !== window.parent) return;
  
  const { type, payload } = event.data;
  
  switch (type) {
    case 'embed:config':
      if (payload.theme) config.theme = payload.theme;
      if (payload.view) config.view = payload.view;
      if (payload.autorun) config.autorun = payload.autorun;
      if (payload.readonly !== undefined) config.readonly = payload.readonly;
      if (payload.showToolbar !== undefined) config.showToolbar = payload.showToolbar;
      break;
      
    case 'embed:projectLoaded':
      projectTitle.value = payload.title;
      break;
      
    case 'embed:testComplete':
      window.parent.postMessage({
        type: 'onTestComplete',
        payload: payload,
      }, '*');
      break;
      
    case 'embed:buildComplete':
      window.parent.postMessage({
        type: 'onBuildComplete',
        payload: payload,
      }, '*');
      break;
      
    case 'embed:fileChange':
      window.parent.postMessage({
        type: 'onFileChange',
        payload: payload,
      }, '*');
      break;
      
    case 'embed:error':
      window.parent.postMessage({
        type: 'onError',
        payload: payload,
      }, '*');
      break;
  }
};

watch(() => route.params.id, async () => {
  const projectId = route.params.id as string;
  if (projectId) {
    await fileSystem.loadProject(projectId);
    if (fileSystem.currentProject) {
      projectTitle.value = fileSystem.currentProject.title;
    }
    if (previewFrame.value) {
      previewFrame.value.src = previewUrl.value;
    }
  }
});
</script>

<style scoped>
.embed-preview {
  display: flex;
  flex-direction: column;
  height: 100vh;
  background: var(--color-background);
}

.embed-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.75rem 1rem;
  background: var(--color-surface);
  border-bottom: 1px solid var(--color-border);
}

.embed-title {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-weight: 600;
  font-size: 0.875rem;
  color: var(--color-text);
}

.embed-icon {
  font-size: 1.25rem;
}

.embed-container {
  flex: 1;
  overflow: hidden;
}

.embed-preview-frame {
  width: 100%;
  height: 100%;
  border: none;
  background: white;
}
</style>