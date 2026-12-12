import { ref, onMounted, onUnmounted, watch } from 'vue';
import { useFileSystemStore } from '@/stores/fileSystem';
import { useRuntimeStore } from '@/stores/runtime';

export function usePreview() {
  const fileSystem = useFileSystemStore();
  const runtime = useRuntimeStore();
  
  const previewFrame = ref<HTMLIFrameElement | null>(null);
  const previewUrl = ref('');
  const isPreviewReady = ref(false);
  const previewError = ref<string | null>(null);

  function generatePreviewUrl(): string {
    // In a real implementation, this would use the Service Worker
    // For now, we'll use a blob URL with the compiled output
    return '';
  }

  async function updatePreview(): Promise<void> {
    if (!fileSystem.currentProject) return;

    try {
      const projectFiles = Object.fromEntries(fileSystem.files);
      const entryFile = '/src/main.ts';
      
      const result = await runtime.buildProject(entryFile, projectFiles);
      
      if (result.errors.length > 0) {
        previewError.value = result.errors.join('\n');
        return;
      }

      previewError.value = null;
      
      // Create HTML with the compiled code
      const html = createPreviewHTML(result);
      const blob = new Blob([html], { type: 'text/html' });
      const url = URL.createObjectURL(blob);
      
      if (previewUrl.value) {
        URL.revokeObjectURL(previewUrl.value);
      }
      
      previewUrl.value = url;
      
      if (previewFrame.value) {
        previewFrame.value.src = url;
      }
    } catch (error) {
      previewError.value = error instanceof Error ? error.message : 'Preview failed';
    }
  }

  function createPreviewHTML(buildResult: any): string {
    const jsChunks = buildResult.chunks.filter((c: any) => c.type === 'js');
    const cssChunks = buildResult.chunks.filter((c: any) => c.type === 'css');
    
    const scripts = jsChunks.map((chunk: any) => `
      <script type="module">
      ${chunk.code}
      </script>
    `).join('\n');
    
    const styles = cssChunks.map((chunk: any) => `
      <style>
      ${chunk.code}
      </style>
    `).join('\n');

    return `
      <!DOCTYPE html>
      <html lang="en">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>${fileSystem.currentProject?.title || 'Vue App'}</title>
        ${styles}
      </head>
      <body>
        <div id="app"></div>
        ${scripts}
      </body>
      </html>
    `;
  }

  function handlePreviewLoad(): void {
    isPreviewReady.value = true;
    
    // Inject HMR client
    if (previewFrame.value?.contentWindow) {
      injectHMRClient(previewFrame.value.contentWindow);
    }
  }

  function injectHMRClient(window: Window): void {
    const script = `
      (function() {
        if (window.__VUE_HMR__) return;
        window.__VUE_HMR__ = true;
        
        const eventSource = new EventSource('/__hmr');
        eventSource.onmessage = (event) => {
          const data = JSON.parse(event.data);
          if (data.type === 'vue:hmr') {
            window.dispatchEvent(new CustomEvent('vite:hmr', { detail: data.payload }));
          }
        };
      })();
    `;
    
    try {
      const scriptEl = window.document.createElement('script');
      scriptEl.textContent = script;
      window.document.head.appendChild(scriptEl);
    } catch (e) {
      console.warn('Could not inject HMR client:', e);
    }
  }

  onMounted(() => {
    watch(() => fileSystem.hasUnsavedChanges, () => {
      // Debounce preview updates
      setTimeout(updatePreview, 1000);
    });
  });

  onUnmounted(() => {
    if (previewUrl.value) {
      URL.revokeObjectURL(previewUrl.value);
    }
  });

  return {
    previewFrame,
    previewUrl,
    isPreviewReady,
    previewError,
    updatePreview,
    handlePreviewLoad,
  };
}