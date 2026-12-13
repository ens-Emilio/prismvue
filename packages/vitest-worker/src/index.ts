import type { WorkerMessage, TestResult } from '@prismvue/shared';
import {
  runTestsInBrowser,
  TestHistoryStore,
  SnapshotTestManager,
  type ProjectFiles,
  type TestRunnerConfig,
} from './runner.js';
import { lintProjectFiles, getDiagnosticCounts, groupDiagnostics } from './linter.js';
import {
  runProjectTypecheck,
  detectCircularDependencies,
  detectDeadCode,
} from './staticAnalysis.js';

export * from './runner.js';
export * from './coverage.js';
export * from './linter.js';
export * from './consoleEngine.js';
export * from './staticAnalysis.js';

const pendingRequests = new Map<string, (result: TestResult) => void>();
const defaultHistoryStore = new TestHistoryStore();
const defaultSnapshotManager = new SnapshotTestManager();

function postWorkerMessage(message: WorkerMessage): void {
  if (typeof self !== 'undefined' && typeof self.postMessage === 'function') {
    self.postMessage(message);
  }
}

async function handleRunTests(message: WorkerMessage): Promise<TestResult> {
  const { payload, requestId: reqId } = message;
  const { testFiles, projectFiles, config } = (payload ?? {}) as {
    testFiles: string[];
    projectFiles: ProjectFiles;
    config?: TestRunnerConfig;
  };

  try {
    postWorkerMessage({
      type: 'log',
      payload: { message: `Running ${testFiles.length} test files...`, level: 'info' },
      requestId: reqId,
    });

    const startTime = Date.now();
    const results = await runTestsInBrowser(testFiles, projectFiles, {
      snapshotManager: defaultSnapshotManager,
      ...config,
    });
    const duration = Date.now() - startTime;

    const finalResult: TestResult = {
      ...results,
      duration,
    };

    defaultHistoryStore.recordRun(finalResult);

    if (reqId) {
      pendingRequests.get(reqId)?.(finalResult);
      pendingRequests.delete(reqId);
    }

    postWorkerMessage({
      type: 'response',
      payload: finalResult,
      requestId: reqId,
    });

    postWorkerMessage({
      type: 'log',
      payload: {
        message: `Tests completed: ${results.passed} passed, ${results.failed} failed`,
        level: results.failed > 0 ? 'error' : 'info',
      },
      requestId: reqId,
    });

    return finalResult;
  } catch (error) {
    const fallbackResult: TestResult = {
      passed: 0,
      failed: 1,
      skipped: 0,
      total: 1,
      duration: 0,
      suites: [
        {
          name: 'Test Runner',
          tests: [
            {
              name: 'Test execution failed',
              status: 'fail',
              duration: 0,
              error: String(error),
            },
          ],
        },
      ],
    };

    if (reqId) {
      pendingRequests.get(reqId)?.(fallbackResult);
      pendingRequests.delete(reqId);
    }

    postWorkerMessage({
      type: 'error',
      payload: { error: String(error) },
      requestId: reqId,
    });

    return fallbackResult;
  }
}

function handleDiagnosticsRequest(message: WorkerMessage): void {
  const { payload, requestId: reqId } = message;
  const { projectFiles = {}, entryPoints = [] } = (payload ?? {}) as {
    projectFiles?: ProjectFiles;
    entryPoints?: string[];
  };

  const lintDiagnostics = lintProjectFiles(projectFiles);
  const typecheck = runProjectTypecheck(projectFiles);
  const allDiagnostics = [...lintDiagnostics, ...typecheck.diagnostics];
  const circular = detectCircularDependencies(projectFiles);
  const deadCode = entryPoints.length > 0 ? detectDeadCode(projectFiles, entryPoints) : null;

  postWorkerMessage({
    type: 'diagnostics',
    payload: {
      diagnostics: allDiagnostics,
      counts: getDiagnosticCounts(allDiagnostics),
      groupedByFile: groupDiagnostics(allDiagnostics, 'file'),
      circularDependencies: circular,
      deadCode,
    },
    requestId: reqId,
  });
}

function dispatchWorkerMessage(message: WorkerMessage): void {
  switch (message.type) {
    case 'test':
      void handleRunTests(message);
      break;
    case 'diagnostics':
      handleDiagnosticsRequest(message);
      break;
    case 'ready':
      postWorkerMessage({ type: 'ready', payload: { status: 'ready' } });
      break;
    default:
      break;
  }
}

if (typeof self !== 'undefined' && typeof self.postMessage === 'function') {
  self.onmessage = (event: MessageEvent<WorkerMessage>) => {
    dispatchWorkerMessage(event.data);
  };
  postWorkerMessage({ type: 'ready', payload: { status: 'ready' } });
}

export function createVitestWorker() {
  return {
    handleMessage: (message: WorkerMessage) => {
      dispatchWorkerMessage(message);
    },
    runTests: handleRunTests,
    getHistoryStore: () => defaultHistoryStore,
    getSnapshotManager: () => defaultSnapshotManager,
  };
}
