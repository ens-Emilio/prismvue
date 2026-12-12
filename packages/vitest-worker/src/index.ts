import type { WorkerMessage, TestResult } from '@prismvue/shared';

interface TestFile {
  path: string;
  content: string;
}

interface ProjectFiles {
  [path: string]: string;
}

const pendingRequests = new Map<string, (result: TestResult) => void>();
let requestId = 0;

function sendMessage(message: WorkerMessage): void {
  self.postMessage(message);
}

async function handleRunTests(message: WorkerMessage): Promise<void> {
  const { payload, requestId: reqId } = message;
  const { testFiles, projectFiles, config } = payload as {
    testFiles: string[];
    projectFiles: ProjectFiles;
    config: Record<string, unknown>;
  };

  try {
    sendMessage({
      type: 'log',
      payload: { message: `Running ${testFiles.length} test files...`, level: 'info' },
      requestId: reqId,
    });

    const startTime = Date.now();
    const results = await runTestsInBrowser(testFiles, projectFiles, config);
    const duration = Date.now() - startTime;

    const finalResult: TestResult = {
      ...results,
      duration,
    };

    if (reqId) {
      pendingRequests.get(reqId)?.(finalResult);
      pendingRequests.delete(reqId);
    }

    sendMessage({
      type: 'log',
      payload: { message: `Tests completed: ${results.passed} passed, ${results.failed} failed`, level: results.failed > 0 ? 'error' : 'success' },
      requestId: reqId,
    });
  } catch (error) {
    if (reqId) {
      pendingRequests.get(reqId)?.({
        passed: 0,
        failed: 1,
        skipped: 0,
        total: 1,
        duration: 0,
        suites: [{
          name: 'Test Runner',
          tests: [{ name: 'Test execution failed', status: 'fail', duration: 0, error: String(error) }],
        }],
      });
      pendingRequests.delete(reqId);
    }
    sendMessage({
      type: 'error',
      payload: { error: String(error) },
      requestId: reqId,
    });
  }
}

async function runTestsInBrowser(
  testFiles: string[],
  projectFiles: ProjectFiles,
  config: Record<string, unknown>
): Promise<TestResult> {
  const doc = (globalThis as any).document;
  const win = (globalThis as any).window;
  if (!doc || !win) {
    throw new Error('Browser DOM unavailable in worker context');
  }

  const iframe = doc.createElement('iframe');
  iframe.style.display = 'none';
  doc.body.appendChild(iframe);

  const testCode = await prepareTestBundle(testFiles, projectFiles);

  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error('Test timeout'));
    }, 30000);

    const handleMessage = (event: MessageEvent) => {
      if (event.data.type === 'vitest-results') {
        clearTimeout(timeout);
        cleanup();
        resolve(event.data.result);
      } else if (event.data.type === 'vitest-error') {
        clearTimeout(timeout);
        cleanup();
        reject(new Error(event.data.error));
      }
    };

    win.addEventListener('message', handleMessage);

    function cleanup() {
      win.removeEventListener('message', handleMessage);
      doc.body.removeChild(iframe);
    }

    iframe.contentWindow?.postMessage({
      type: 'run-tests',
      code: testCode,
      config,
    }, '*');
  });
}

async function prepareTestBundle(
  testFiles: string[],
  projectFiles: ProjectFiles
): Promise<string> {
  const imports: string[] = [];
  const testCode: string[] = [];

  for (const testFile of testFiles) {
    const content = projectFiles[testFile];
    if (!content) continue;

    imports.push(`import '${testFile}';`);
  }

  return `
    import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
    ${imports.join('\n')}
    
    // Test results will be collected by vitest
    if (typeof window !== 'undefined') {
      window.__VITEST_RESULTS__ = [];
    }
  `;
}

function createTestRunnerHTML(testCode: string): string {
  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <title>Vitest Runner</title>
      <script type="module">
        import { defineConfig } from 'vitest/config';
        import { startVitest } from 'vitest';
        
        const config = defineConfig({
          test: {
            browser: {
              enabled: true,
              provider: 'webdriverio',
              headless: true,
            },
            globals: true,
          },
        });
        
        startVitest('run', [], config).then(({ exitCode }) => {
          parent.postMessage({ type: 'vitest-results', exitCode }, '*');
        }).catch((error) => {
          parent.postMessage({ type: 'vitest-error', error: error.message }, '*');
        });
      </script>
    </head>
    <body></body>
    </html>
  `;
}

self.onmessage = (event: MessageEvent<WorkerMessage>) => {
  const message = event.data;
  
  switch (message.type) {
    case 'test':
      handleRunTests(message);
      break;
    case 'ready':
      sendMessage({ type: 'ready', payload: { status: 'ready' } });
      break;
    default:
      console.warn('Unknown message type in vitest-worker:', message.type);
  }
};

sendMessage({ type: 'ready', payload: { status: 'ready' } });

export function createVitestWorker() {
  return {
    handleMessage: (message: any) => {
      self.onmessage?.({ data: message } as MessageEvent);
    },
  };
}