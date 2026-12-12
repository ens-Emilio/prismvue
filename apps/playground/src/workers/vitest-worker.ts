import { createVitestWorker } from '@prismvue/vitest-worker';

const worker = createVitestWorker();

self.onmessage = (event: MessageEvent) => {
  worker.handleMessage(event.data);
};

self.onerror = (error) => {
  console.error('Vitest worker error:', error);
};

export {};