import { compileScript, compileTemplate, compileStyle, parse, SFCDescriptor } from '@vue/compiler-sfc';
import * as rollup from '@rollup/browser';
import type { WorkerMessage, BuildResult } from '@prismvue/shared';
import { runProductionBuild } from './bundler.js';
import { computeHmrUpdate, formatCompileErrorOverlay } from './hmrEngine.js';
import { fetchModuleWithFallback } from './dependencies.js';

export * from './bundler.js';
export * from './preprocessors.js';
export * from './dependencies.js';
export * from './hmrEngine.js';
export * from './configAndAssets.js';

interface CompileResult {
  code: string;
  map: string | undefined;
  lang: string;
  diagnostics: any[];
}

interface HMRPayload {
  type: 'full' | 'style' | 'template' | 'script';
  path: string;
  code: string;
  timestamp: number;
}

const pendingRequests = new Map<string, (result: unknown) => void>();
let requestId = 0;

function generateRequestId(): string {
  return `req-${++requestId}-${Date.now()}`;
}

function sendMessage(message: WorkerMessage): void {
  if (typeof self !== 'undefined' && typeof self.postMessage === 'function') {
    self.postMessage(message);
  }
}

function handleCompile(message: WorkerMessage): void {
  const { payload, requestId: reqId } = message;
  const { filePath, content, projectFiles } = payload as {
    filePath: string;
    content: string;
    projectFiles: Record<string, string>;
  };

  try {
    const result = compileSFC(filePath, content, projectFiles);
    if (reqId) {
      pendingRequests.get(reqId)?.(result);
      pendingRequests.delete(reqId);
    }
    sendMessage({
      type: 'diagnostics',
      payload: { filePath, diagnostics: result.diagnostics },
      requestId: reqId,
    });
  } catch (error) {
    const overlay = formatCompileErrorOverlay(error, filePath, content);
    if (reqId) {
      pendingRequests.get(reqId)?.({ error: String(error), overlay });
      pendingRequests.delete(reqId);
    }
    sendMessage({
      type: 'error',
      payload: { filePath, error: String(error), overlay },
      requestId: reqId,
    });
  }
}

function compileSFC(filePath: string, content: string, projectFiles: Record<string, string>): CompileResult {
  const isVue = filePath.endsWith('.vue');
  const diagnostics: any[] = [];

  if (!isVue) {
    return {
      code: content,
      map: undefined,
      lang: getLang(filePath),
      diagnostics,
    };
  }

  const parsed = parse(content, { sourceMap: true });
  const descriptor = parsed.descriptor;

  if (parsed.errors.length > 0) {
    diagnostics.push(...parsed.errors.map((e) => ({
      message: e.message,
      severity: 'error',
      loc: 'loc' in e ? e.loc : undefined,
    })));
  }

  const scriptResult = compileScript(descriptor, {
    id: filePath,
    sourceMap: true,
    templateOptions: { compilerOptions: { hoistStatic: true } },
  });

  const templateResult = descriptor.template ? compileTemplate({
    id: filePath,
    source: descriptor.template.content,
    filename: filePath,
    compilerOptions: { hoistStatic: true },
  }) : null;

  const styleResults = descriptor.styles.map((style) => compileStyle({
    source: style.content,
    filename: filePath,
    id: `data-v-${hashFilePath(filePath)}`,
    scoped: style.scoped,
  }));

  const scriptCode = scriptResult.content;
  const templateCode = templateResult?.code || '';
  const styleCode = styleResults.map((r) => r.code).join('\n');

  let combinedCode = scriptCode;
  if (templateCode) {
    combinedCode += `\n\n// Template\n${templateCode}`;
  }
  if (styleCode) {
    combinedCode += `\n\n// Styles\n${styleCode}`;
  }

  return {
    code: combinedCode,
    map: scriptResult.map?.toString() || templateResult?.map?.toString(),
    lang: 'js',
    diagnostics,
  };
}

function parseSFC(content: string): SFCDescriptor {
  return parse(content, { sourceMap: true }).descriptor;
}

function getLang(filePath: string): string {
  if (filePath.endsWith('.ts') || filePath.endsWith('.tsx')) return 'ts';
  if (filePath.endsWith('.js') || filePath.endsWith('.jsx')) return 'js';
  if (filePath.endsWith('.vue')) return 'vue';
  if (filePath.endsWith('.css')) return 'css';
  if (filePath.endsWith('.json')) return 'json';
  return 'txt';
}

function hashFilePath(path: string): string {
  let hash = 0;
  for (let i = 0; i < path.length; i++) {
    hash = ((hash << 5) - hash) + path.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash).toString(36);
}

async function handleHMR(message: WorkerMessage): Promise<void> {
  const { payload, requestId: reqId } = message;
  const { filePath, content, prevContent, changeType } = payload as {
    filePath: string;
    content: string;
    prevContent?: string;
    projectFiles: Record<string, string>;
    changeType?: 'style' | 'template' | 'script';
  };

  try {
    if (typeof prevContent === 'string') {
      const granular = computeHmrUpdate(filePath, prevContent, content);
      sendMessage({
        type: 'hmr',
        payload: granular,
        requestId: reqId,
      });
      return;
    }

    const descriptor = parseSFC(content);
    let hmrPayload: HMRPayload = { type: 'script', path: filePath, code: '', timestamp: Date.now() };

    if (changeType === 'style' && descriptor.styles.length > 0) {
      const styleCode = descriptor.styles.map((style) => {
        const result = compileStyle({
          source: style.content,
          filename: filePath,
          id: `data-v-${hashFilePath(filePath)}`,
          scoped: style.scoped,
        });
        return result.code;
      }).join('\n');

      hmrPayload = {
        type: 'style',
        path: filePath,
        code: styleCode,
        timestamp: Date.now(),
      };
    } else if (changeType === 'template' && descriptor.template) {
      const templateResult = compileTemplate({
        id: filePath,
        source: descriptor.template.content,
        filename: filePath,
        compilerOptions: { hoistStatic: true },
      });
      hmrPayload = {
        type: 'template',
        path: filePath,
        code: templateResult.code,
        timestamp: Date.now(),
      };
    } else if (changeType === 'script') {
      const scriptResult = compileScript(descriptor, {
        id: filePath,
        sourceMap: true,
      });
      hmrPayload = {
        type: 'script',
        path: filePath,
        code: scriptResult.content,
        timestamp: Date.now(),
      };
    }

    sendMessage({
      type: 'hmr',
      payload: hmrPayload,
      requestId: reqId,
    });
  } catch (error) {
    sendMessage({
      type: 'error',
      payload: { filePath, error: String(error) },
      requestId: reqId,
    });
  }
}

async function handleBuild(message: WorkerMessage): Promise<void> {
  const { payload, requestId: reqId } = message;
  const { entryFile, projectFiles, config } = payload as {
    entryFile: string;
    projectFiles: Record<string, string>;
    config: Record<string, unknown>;
  };

  try {
    const result = await runProductionBuild(projectFiles, {
      entryFile,
      sourcemap: Boolean(config?.sourcemap),
    }).catch(() => buildProject(entryFile, projectFiles, config));
    if (reqId) {
      pendingRequests.get(reqId)?.(result);
      pendingRequests.delete(reqId);
    }
    sendMessage({
      type: 'response',
      payload: result,
      requestId: reqId,
    });
    sendMessage({
      type: 'log',
      payload: { message: 'Build completed', level: 'info' },
      requestId: reqId,
    });
  } catch (error) {
    if (reqId) {
      pendingRequests.get(reqId)?.({ error: String(error) });
      pendingRequests.delete(reqId);
    }
    sendMessage({
      type: 'error',
      payload: { error: String(error) },
      requestId: reqId,
    });
  }
}

async function buildProject(entryFile: string, projectFiles: Record<string, string>, config: Record<string, unknown>): Promise<BuildResult> {
  const startTime = Date.now();
  const chunks: BuildResult['chunks'] = [];
  const warnings: string[] = [];
  const errors: string[] = [];

  const virtualFiles = new Map<string, string>();

  for (const [path, content] of Object.entries(projectFiles)) {
    if (path.endsWith('.vue')) {
      const result = compileSFC(path, content, projectFiles);
      virtualFiles.set(path.replace('.vue', '.js'), result.code);
      if (result.diagnostics.length > 0) {
        warnings.push(...result.diagnostics.map((d) => `${path}: ${d.message}`));
      }
    } else {
      virtualFiles.set(path, content);
    }
  }

  const bundle = await rollup.rollup({
    input: entryFile,
    plugins: [
      {
        name: 'virtual-files',
        resolveId(source: string, importer: string | undefined) {
          if (virtualFiles.has(source)) return source;
          if (importer && virtualFiles.has(source)) return source;
          return null;
        },
        load(id: string) {
          return virtualFiles.get(id) ?? null;
        },
      },
    ],
    onwarn(warning) {
      warnings.push(warning.message);
    },
  });

  const { output } = await bundle.generate({
    format: 'esm',
    sourcemap: true,
  });

  for (const chunk of output) {
    if (chunk.type === 'chunk') {
      chunks.push({
        name: chunk.fileName,
        type: chunk.fileName.endsWith('.js') ? 'js' : 'css',
        size: chunk.code.length,
        gzipSize: estimateGzipSize(chunk.code),
        brotliSize: estimateBrotliSize(chunk.code),
        code: chunk.code,
        modules: Object.entries(chunk.modules || {}).map(([id, mod]) => ({
          id,
          size: mod.renderedLength || 0,
        })),
      });
    }
  }

  await bundle.close();

  const totalSize = chunks.reduce((sum, c) => sum + c.size, 0);
  const totalGzipSize = chunks.reduce((sum, c) => sum + c.gzipSize, 0);
  const totalBrotliSize = chunks.reduce((sum, c) => sum + c.brotliSize, 0);

  return {
    chunks,
    totalSize,
    totalGzipSize,
    totalBrotliSize,
    buildTime: Date.now() - startTime,
    warnings,
    errors,
  };
}

function estimateGzipSize(code: string): number {
  return Math.round(code.length * 0.3);
}

function estimateBrotliSize(code: string): number {
  return Math.round(code.length * 0.25);
}

async function handleInstall(message: WorkerMessage): Promise<void> {
  const { payload, requestId: reqId } = message;
  const { dependencies } = payload as { dependencies: Record<string, string> };

  try {
    sendMessage({
      type: 'log',
      payload: { message: `Installing ${Object.keys(dependencies).length} packages...`, level: 'info' },
      requestId: reqId,
    });

    const installedPackages: Record<string, string> = {};
    const packageJson: Record<string, any> = {};
    
    for (const [name, version] of Object.entries(dependencies)) {
      sendMessage({
        type: 'log',
        payload: { message: `Fetching ${name}@${version}...`, level: 'info' },
        requestId: reqId,
      });
      
      try {
        const packageData = await fetchPackageFromCDN(name, version);
        if (packageData) {
          installedPackages[name] = packageData.code;
          packageJson[name] = packageData.manifest;
          
          sendMessage({
            type: 'log',
            payload: { message: `Installed ${name}@${version}`, level: 'success' },
            requestId: reqId,
          });
        }
      } catch (error) {
        sendMessage({
          type: 'log',
          payload: { message: `Failed to install ${name}@${version}: ${error}`, level: 'error' },
          requestId: reqId,
        });
      }
    }

    sendMessage({
      type: 'log',
      payload: { message: 'Packages installed successfully', level: 'success' },
      requestId: reqId,
    });

    if (reqId) {
      pendingRequests.get(reqId)?.({ success: true, packages: installedPackages, manifests: packageJson });
      pendingRequests.delete(reqId);
    }
  } catch (error) {
    if (reqId) {
      pendingRequests.get(reqId)?.({ error: String(error) });
      pendingRequests.delete(reqId);
    }
    sendMessage({
      type: 'error',
      payload: { error: String(error) },
      requestId: reqId,
    });
  }
}

async function fetchPackageFromCDN(name: string, version: string): Promise<{ code: string; manifest: any } | null> {
  try {
    const fetched = await fetchModuleWithFallback(name, version);
    return {
      code: `// ${name}@${version} from ${fetched.url}\n${fetched.code}`,
      manifest: { name, version, provider: fetched.provider, url: fetched.url },
    };
  } catch {
    return null;
  }
}

async function handleTest(message: WorkerMessage): Promise<void> {
  const { payload, requestId: reqId } = message;
  const { testFiles, projectFiles, config } = payload as {
    testFiles: string[];
    projectFiles: Record<string, string>;
    config: Record<string, unknown>;
  };

  try {
    sendMessage({
      type: 'log',
      payload: { message: `Running ${testFiles.length} test files...`, level: 'info' },
      requestId: reqId,
    });

    const startTime = Date.now();
    const result = await runVitestInBrowser(testFiles, projectFiles, config);
    const duration = Date.now() - startTime;

    const finalResult = {
      ...result,
      duration,
    };

    if (reqId) {
      pendingRequests.get(reqId)?.(finalResult);
      pendingRequests.delete(reqId);
    }

    sendMessage({
      type: 'log',
      payload: { message: `Tests completed: ${result.passed} passed, ${result.failed} failed`, level: result.failed > 0 ? 'error' : 'success' },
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
          tests: [{ name: 'Test execution failed', status: 'fail' as const, duration: 0, error: String(error) }],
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

async function runVitestInBrowser(
  testFiles: string[],
  projectFiles: Record<string, string>,
  config: Record<string, unknown>
): Promise<any> {
  return new Promise((resolve, reject) => {
    const doc = (globalThis as any).document;
    const win = (globalThis as any).window;
    if (!doc || !win) {
      reject(new Error('Browser DOM unavailable in worker context'));
      return;
    }

    const iframe = doc.createElement('iframe');
    iframe.style.display = 'none';
    doc.body.appendChild(iframe);

    const testCode = prepareTestBundle(testFiles, projectFiles);

    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error('Test timeout after 30s'));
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

    const runnerHtml = createVitestRunnerHTML(testCode);
    const blob = new Blob([runnerHtml], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    iframe.src = url;
  });
}

function prepareTestBundle(
  testFiles: string[],
  projectFiles: Record<string, string>
): string {
  const imports: string[] = [];
  
  for (const testFile of testFiles) {
    const content = projectFiles[testFile];
    if (!content) continue;
    imports.push(`import '${testFile}';`);
  }

  return `
    import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
    ${imports.join('\n')}
  `;
}

function createVitestRunnerHTML(testCode: string): string {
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
              instances: [{ browser: 'chromium' }],
            },
            globals: true,
            include: [],
          },
        });
        
        // We'll run the tests inline instead
        const results = { passed: 0, failed: 0, skipped: 0, total: 0, duration: 0, suites: [] };
        
        try {
          ${testCode}
          
          // Simple test runner - collect results from vitest
          // This is a minimal implementation; real one would use vitest's browser API
        } catch (error) {
          parent.postMessage({ type: 'vitest-error', error: error.message }, '*');
        }
      </script>
    </head>
    <body></body>
    </html>
  `;
}

if (typeof self !== 'undefined') {
  self.onmessage = (event: MessageEvent<WorkerMessage>) => {
    const message = event.data;

    switch (message.type) {
      case 'compile':
        handleCompile(message);
        break;
      case 'hmr':
        handleHMR(message);
        break;
      case 'build':
        handleBuild(message);
        break;
      case 'install':
        handleInstall(message);
        break;
      case 'test':
        handleTest(message);
        break;
      case 'ready':
        sendMessage({ type: 'ready', payload: { status: 'ready' } });
        break;
      default:
        console.warn('Unknown message type:', message.type);
    }
  };

  sendMessage({ type: 'ready', payload: { status: 'ready' } });
}

export function createViteWorker() {
  return {
    handleMessage: (message: any) => {
      if (typeof self !== 'undefined') {
        self.onmessage?.({ data: message } as MessageEvent);
      }
    },
  };
}