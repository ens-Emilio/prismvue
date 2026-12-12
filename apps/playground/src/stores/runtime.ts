import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import type { BuildResult, TestResult, WorkerMessage } from '@prismvue/shared';
import { useEditorStore } from './editor';

export const useRuntimeStore = defineStore('runtime', () => {
  const viteWorker = ref<Worker | null>(null);
  const vitestWorker = ref<Worker | null>(null);
  const isViteReady = ref(false);
  const isVitestReady = ref(false);
  const terminalLogs = ref<Array<{ level: string; message: string; timestamp: number }>>([]);
  const buildResult = ref<BuildResult | null>(null);
  const testResult = ref<TestResult | null>(null);
  const isBuilding = ref(false);
  const isTesting = ref(false);
  const pendingRequests = ref<Map<string, { resolve: (value: any) => void; reject: (error: Error) => void }>>(new Map());
  let requestId = 0;

  function initializeWorkers(): void {
    if (typeof Worker === 'undefined') {
      console.warn('Web Workers not supported');
      return;
    }

    // Use relative paths for workers that work with Vite
    viteWorker.value = new Worker(new URL('../workers/vite-worker.ts', import.meta.url), { type: 'module' });
    vitestWorker.value = new Worker(new URL('../workers/vitest-worker.ts', import.meta.url), { type: 'module' });

    setupWorkerListeners(viteWorker.value, 'vite');
    setupWorkerListeners(vitestWorker.value, 'vitest');
  }

  function setupWorkerListeners(worker: Worker, type: 'vite' | 'vitest'): void {
    worker.onmessage = (event: MessageEvent<WorkerMessage>) => {
      const message = event.data;
      const payload = message.payload as any;

      switch (message.type) {
        case 'ready':
          if (type === 'vite') isViteReady.value = true;
          else isVitestReady.value = true;
          break;
        case 'log':
          addLog(payload.level, payload.message);
          break;
        case 'error':
          addLog('error', payload.error);
          rejectPending(message.requestId, new Error(payload.error));
          break;
        case 'diagnostics':
          if (type === 'vite') {
            const editorStore = useEditorStore();
            editorStore.setDiagnostics(payload.filePath, payload.diagnostics);
          }
          break;
        case 'hmr':
          handleHMR(payload);
          break;
        case 'response':
          handleResponse(message);
          break;
        default:
          break;
      }
    };

    worker.onerror = (error) => {
      addLog('error', `${type} worker error: ${error.message}`);
    };
  }

  function addLog(level: string, message: string): void {
    terminalLogs.value.push({ level, message, timestamp: Date.now() });
    if (terminalLogs.value.length > 1000) {
      terminalLogs.value = terminalLogs.value.slice(-500);
    }
  }

  function clearLogs(): void {
    terminalLogs.value = [];
  }

  function handleResponse(message: WorkerMessage): void {
    const pending = pendingRequests.value.get(message.requestId || '');
    if (pending) {
      pendingRequests.value.delete(message.requestId || '');
      if (message.type === 'error') {
        pending.reject(new Error(message.payload as string));
      } else {
        pending.resolve(message.payload);
      }
    }
  }

  function resolvePending(requestId: string | undefined, value: any): void {
    if (!requestId) return;
    const pending = pendingRequests.value.get(requestId);
    if (pending) {
      pendingRequests.value.delete(requestId);
      pending.resolve(value);
    }
  }

  function rejectPending(requestId: string | undefined, error: Error): void {
    if (!requestId) return;
    const pending = pendingRequests.value.get(requestId);
    if (pending) {
      pendingRequests.value.delete(requestId);
      pending.reject(error);
    }
  }

  function sendToVite(message: Omit<WorkerMessage, 'requestId'>): Promise<any> {
    return sendMessage(viteWorker.value, message);
  }

  function sendToVitest(message: Omit<WorkerMessage, 'requestId'>): Promise<any> {
    return sendMessage(vitestWorker.value, message);
  }

  function sendMessage(worker: Worker | null, message: Omit<WorkerMessage, 'requestId'>): Promise<any> {
    if (!worker) {
      return Promise.reject(new Error('Worker not initialized'));
    }

    return new Promise((resolve, reject) => {
      const id = `req-${++requestId}-${Date.now()}`;
      pendingRequests.value.set(id, { resolve, reject });

      worker.postMessage({ ...message, requestId: id });

      setTimeout(() => {
        if (pendingRequests.value.has(id)) {
          pendingRequests.value.delete(id);
          reject(new Error('Request timeout'));
        }
      }, 30000);
    });
  }

  async function compileFile(filePath: string, content: string, projectFiles: Record<string, string>): Promise<any> {
    return sendToVite({
      type: 'compile',
      payload: { filePath, content, projectFiles },
    });
  }

  async function triggerHMR(filePath: string, content: string, projectFiles: Record<string, string>, changeType: 'style' | 'template' | 'script'): Promise<void> {
    await sendToVite({
      type: 'hmr',
      payload: { filePath, content, projectFiles, changeType },
    });
  }

  function normalizeProjectFiles(
    input: Array<{ path: string; content: string; isDirectory?: boolean }> | Record<string, string | { content: string; isDirectory?: boolean }>
  ): Record<string, string> {
    const out: Record<string, string> = {};
    if (Array.isArray(input)) {
      for (const f of input) {
        if (!f.isDirectory) out[f.path] = f.content;
      }
      return out;
    }
    for (const [k, v] of Object.entries(input)) {
      if (typeof v === 'string') out[k] = v;
      else if (v && !v.isDirectory) out[k] = v.content;
    }
    return out;
  }

  async function buildProject(
    entryOrFiles: string | Array<{ path: string; content: string; isDirectory?: boolean }>,
    projectFiles?: Record<string, string | { content: string; isDirectory?: boolean }>
  ): Promise<BuildResult> {
    isBuilding.value = true;
    try {
      const entryFile = typeof entryOrFiles === 'string' ? entryOrFiles : '/src/main.ts';
      const filesMap = typeof entryOrFiles === 'string'
        ? normalizeProjectFiles(projectFiles || {})
        : normalizeProjectFiles(entryOrFiles);

      const result = await sendToVite({
        type: 'build',
        payload: { entryFile, projectFiles: filesMap, config: {} },
      });
      buildResult.value = result;
      return result;
    } finally {
      isBuilding.value = false;
    }
  }

  async function runTests(
    testFilesOrAll: string[] | Array<{ path: string; content: string; isDirectory?: boolean }>,
    projectFiles?: Record<string, string | { content: string; isDirectory?: boolean }>
  ): Promise<TestResult> {
    isTesting.value = true;
    try {
      const isStringArray = testFilesOrAll.length === 0 || typeof testFilesOrAll[0] === 'string';
      const filesMap = isStringArray
        ? normalizeProjectFiles(projectFiles || {})
        : normalizeProjectFiles(testFilesOrAll as Array<{ path: string; content: string; isDirectory?: boolean }>);
      const testFiles = isStringArray
        ? (testFilesOrAll as string[])
        : Object.keys(filesMap).filter((p) => /\.(spec|test)\.[jt]sx?$/.test(p));

      const result = await sendToVitest({
        type: 'test',
        payload: { testFiles, projectFiles: filesMap, config: {} },
      });
      testResult.value = result;
      return result;
    } finally {
      isTesting.value = false;
    }
  }

  async function installPackages(dependencies: Record<string, string>): Promise<void> {
    await sendToVite({
      type: 'install',
      payload: { dependencies },
    });
  }

  function handleHMR(payload: any): void {
    const event = new CustomEvent('vite:hmr', { detail: payload });
    window.dispatchEvent(event);
  }

  function dispose(): void {
    viteWorker.value?.terminate();
    vitestWorker.value?.terminate();
    viteWorker.value = null;
    vitestWorker.value = null;
    isViteReady.value = false;
    isVitestReady.value = false;
  }

  return {
    viteWorker,
    vitestWorker,
    isViteReady,
    isVitestReady,
    terminalLogs,
    buildResult,
    testResult,
    isBuilding,
    isTesting,
    initializeWorkers,
    addLog,
    clearLogs,
    compileFile,
    triggerHMR,
    buildProject,
    runTests,
    installPackages,
    dispose,
  };
});