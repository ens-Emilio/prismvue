import { createViteWorker } from '@prismvue/vite-worker';

const worker = createViteWorker();

self.onmessage = (event: MessageEvent) => {
  worker.handleMessage(event.data);
};

self.onerror = (error) => {
  console.error('Vite worker error:', error);
};

export {};