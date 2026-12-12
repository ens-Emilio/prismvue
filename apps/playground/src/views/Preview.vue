<template>
  <div class="preview-view">
    <div class="preview-container" ref="appContainer"></div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useFileSystemStore } from '@/stores/fileSystem';
import { useRuntimeStore } from '@/stores/runtime';

const route = useRoute();
const fileSystem = useFileSystemStore();
const runtime = useRuntimeStore();

const appContainer = ref<HTMLDivElement | null>(null);
let vueApp: any = null;
let hmrListener: ((event: Event) => void) | null = null;

onMounted(async () => {
  const projectId = route.params.id as string;
  
  if (projectId && !fileSystem.currentProject) {
    await fileSystem.loadProject(projectId);
  }
  
  if (!fileSystem.currentProject) {
    console.error('No project loaded');
    return;
  }
  
  await mountPreviewApp();
  
  hmrListener = handleHMRUpdate;
  window.addEventListener('vite:hmr', hmrListener);
  
  window.addEventListener('message', handleEmbedMessage);
});

onUnmounted(() => {
  if (hmrListener) {
    window.removeEventListener('vite:hmr', hmrListener);
  }
  window.removeEventListener('message', handleEmbedMessage);
  
  if (vueApp) {
    vueApp.unmount();
    vueApp = null;
  }
});

async function mountPreviewApp(): Promise<void> {
  if (!appContainer.value || !fileSystem.currentProject) return;
  
  const projectFiles = Object.fromEntries(fileSystem.files);
  const entryFile = '/src/main.ts';
  
  try {
    const result = await runtime.buildProject(entryFile, projectFiles);
    
    if (result.errors.length > 0) {
      console.error('Build errors:', result.errors);
      appContainer.value.innerHTML = buildErrorHTML(result.errors);
      return;
    }
    
    const html = createPreviewHTML(result);
    const blob = new Blob([html], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    
    const iframe = document.createElement('iframe');
    iframe.style.width = '100%';
    iframe.style.height = '100%';
    iframe.style.border = 'none';
    iframe.src = url;
    iframe.sandbox.add('allow-scripts');
    iframe.sandbox.add('allow-same-origin');
    iframe.sandbox.add('allow-forms');
    iframe.sandbox.add('allow-modals');
    
    appContainer.value.innerHTML = '';
    appContainer.value.appendChild(iframe);
    
    iframe.onload = () => {
      injectPreviewCommunication(iframe);
    };
    
  } catch (error) {
    console.error('Preview mount failed:', error);
    if (appContainer.value) {
      appContainer.value.innerHTML = buildErrorHTML([error instanceof Error ? error.message : String(error)]);
    }
  }
}

function buildErrorHTML(errors: string[]): string {
  return '<div style="padding: 2rem; text-align: center; color: #f85149;">' +
    '<h2>Build Error</h2>' +
    '<pre style="text-align: left; background: #0d1117; padding: 1rem; border-radius: 4px; overflow: auto;">' +
    errors.join('\\n') +
    '</pre>' +
    '</div>';
}

function createPreviewHTML(buildResult: any): string {
  const jsChunks = buildResult.chunks.filter((c: any) => c.type === 'js');
  const cssChunks = buildResult.chunks.filter((c: any) => c.type === 'css');
  
  const scriptOpen = '<script type="module">';
  const scriptClose = '</' + 'script>';
  const styleOpen = '<style>';
  const styleClose = '</' + 'style>';
  
  const scripts = jsChunks.map((chunk: any) => {
    const code = chunk.code.replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return scriptOpen + '\\n' + code + '\\n' + scriptClose;
  }).join('\\n');
  
  const styles = cssChunks.map((chunk: any) => {
    const code = chunk.code.replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return styleOpen + '\\n' + code + '\\n' + styleClose;
  }).join('\\n');

  return '<!DOCTYPE html>' +
    '<html lang="en">' +
    '<head>' +
    '<meta charset="UTF-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1.0">' +
    '<title>' + (fileSystem.currentProject?.title || 'Vue App') + '</title>' +
    styles +
    '</head>' +
    '<body>' +
    '<div id="app"></div>' +
    scripts +
    '</body>' +
    '</html>';
}

function injectPreviewCommunication(iframe: HTMLIFrameElement): void {
  const script = '(function() {' +
    'window.addEventListener("message", (event) => {' +
    'if (event.source !== parent) return;' +
    'const data = event.data;' +
    'if (!data || !data.type) return;' +
    'switch (data.type) {' +
    'case "embed:injectFiles": break;' +
    'case "embed:getFile": ' +
    'if (event.ports[0]) {' +
    'event.ports[0].postMessage({ content: "" });' +
    '}' +
    'break;' +
    'case "embed:setTheme": ' +
    'document.documentElement.setAttribute("data-theme", data.payload?.theme);' +
    'break;' +
    'case "embed:setView": break;' +
    'case "embed:runTests": break;' +
    'case "embed:build": break;' +
    'case "embed:destroy": window.close(); break;' +
    '}' +
    '});' +
    'parent.postMessage({ type: "embed:projectLoaded", payload: { title: document.title } }, "*");' +
    'const originalLog = console.log;' +
    'console.log = (...args) => {' +
    'parent.postMessage({ type: "embed:log", payload: { level: "log", message: args.map(String).join(" ") } }, "*");' +
    'originalLog.apply(console, args);' +
    '};' +
    'const originalError = console.error;' +
    'console.error = (...args) => {' +
    'parent.postMessage({ type: "embed:log", payload: { level: "error", message: args.map(String).join(" ") } }, "*");' +
    'originalError.apply(console, args);' +
    '};' +
    'const originalWarn = console.warn;' +
    'console.warn = (...args) => {' +
    'parent.postMessage({ type: "embed:log", payload: { level: "warning", message: args.map(String).join(" ") } }, "*");' +
    'originalWarn.apply(console, args);' +
    '};' +
    '})();';
  
  try {
    const scriptEl = iframe.contentWindow?.document.createElement('script');
    if (scriptEl) {
      scriptEl.textContent = script;
      iframe.contentWindow?.document.head.appendChild(scriptEl);
    }
  } catch (e) {
    console.warn('Could not inject preview communication:', e);
  }
}

function handleHMRUpdate(event: Event): void {
  const payload = (event as CustomEvent).detail;
  console.log('HMR update received in preview:', payload);
  
  if (appContainer.value?.firstElementChild instanceof HTMLIFrameElement) {
    const iframe = appContainer.value.firstElementChild as HTMLIFrameElement;
    iframe.src = iframe.src;
  }
}

function handleEmbedMessage(event: MessageEvent): void {
  if (event.source !== window.parent) return;
  
  const { type, payload } = event.data;
  
  switch (type) {
    case 'embed:config':
      break;
  }
}

(window as any).__PRISMVUE_PREVIEW_SDK__ = {
  getFile: async (path: string) => {
    const file = fileSystem.files.get(path);
    return file?.content || '';
  },
  onFileChange: (callback: (path: string, content: string) => void) => {},
};
</script>

<style scoped>
.preview-view {
  width: 100%;
  height: 100vh;
  overflow: hidden;
}

.preview-container {
  width: 100%;
  height: 100%;
}
</style>