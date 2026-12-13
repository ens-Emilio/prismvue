import type { EmbedConfig, TestResult, Project } from '@prismvue/shared';
import {
  EMBED_COMMANDS,
  EMBED_EVENTS,
  OriginGuard,
  createEmbedEnvelope,
  isValidEmbedMessage,
} from './security.js';
import {
  applyEmbedTokensToElement,
  buildEmbedUrl,
  buildStatelessEmbedUrl,
  parseHighlightRanges,
  type EmbedUrlParams,
  type StatelessProjectPayload,
} from './urlParams.js';

export interface EmbedSDKOptions {
  iframe: HTMLIFrameElement;
  targetOrigin?: string;
  allowedOrigins?: string[];
  tokens?: Record<string, string>;
  autoSyncDarkClass?: boolean;
  requestTimeoutMs?: number;
}

export interface EmbedResizePayload {
  width: number;
  height: number;
}

export interface EmbedTutorialStepChangePayload {
  stepIndex: number;
  stepId: string;
  completed: boolean;
}

export interface EmbedEvents {
  onReady: (project: Project) => void;
  onChange: (filePath: string, content: string) => void;
  onCodeChange: (filePath: string, content: string) => void;
  onTestComplete: (result: TestResult) => void;
  onFileCreate: (filePath: string) => void;
  onFileDelete: (filePath: string) => void;
  onFileRename: (oldPath: string, newPath: string) => void;
  onBuildComplete: (result: any) => void;
  onError: (error: string) => void;
  onConsoleLog: (level: string, message: string) => void;
  onResize: (dimensions: EmbedResizePayload) => void;
  onTutorialStepChange: (payload: EmbedTutorialStepChangePayload) => void;
}

type EventHandler<K extends keyof EmbedEvents> = EmbedEvents[K];

export interface LazyLoadOptions {
  rootMargin?: string;
  threshold?: number;
}

export interface ClickToLoadOptions {
  title?: string;
  description?: string;
  buttonLabel?: string;
  previewImageUrl?: string;
  theme?: 'light' | 'dark';
  height?: string;
}

export interface AutoResizeOptions {
  minHeight?: number;
  maxHeight?: number;
}

export interface MountEmbedOptions extends Partial<EmbedConfig> {
  baseUrl?: string;
  targetOrigin?: string;
  allowedOrigins?: string[];
  tokens?: Record<string, string>;
  autoSyncDarkClass?: boolean;
  lazy?: boolean | LazyLoadOptions;
  clickToLoad?: boolean | ClickToLoadOptions;
  autoResize?: boolean | AutoResizeOptions;
  timeoutMs?: number;
  statelessProject?: StatelessProjectPayload;
  openInPrismVue?: boolean;
  onReady?: EmbedEvents['onReady'];
  onChange?: EmbedEvents['onChange'];
  onTestComplete?: EmbedEvents['onTestComplete'];
  onBuildComplete?: EmbedEvents['onBuildComplete'];
  onError?: EmbedEvents['onError'];
  onResize?: EmbedEvents['onResize'];
}

export class EmbedSDK {
  private iframe: HTMLIFrameElement;
  private targetOrigin: string;
  private originGuard: OriginGuard | null = null;
  private requestTimeoutMs: number;
  private messageId = 0;
  private pendingRequests = new Map<
    number,
    { resolve: (value: any) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }
  >();
  private eventHandlers: Partial<Record<keyof EmbedEvents, Set<Function>>> = {};
  private isReady = false;
  private project: Project | null = null;
  private themeObserver: MutationObserver | null = null;
  private initialTokens?: Record<string, string>;
  private boundMessageListener: ((event: MessageEvent) => void) | null = null;
  private cleanupCallbacks: Array<() => void> = [];

  constructor(options: EmbedSDKOptions) {
    this.iframe = options.iframe;
    this.targetOrigin = options.targetOrigin || '*';
    this.requestTimeoutMs = options.requestTimeoutMs ?? 10000;
    this.initialTokens = options.tokens;

    if (options.allowedOrigins && options.allowedOrigins.length > 0) {
      this.originGuard = new OriginGuard(options.allowedOrigins);
    }

    this.setupMessageListener();
    if (options.autoSyncDarkClass !== false) {
      this.setupHostThemeObserver();
    }
  }

  private setupHostThemeObserver(): void {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    const syncHostTheme = () => {
      const isDark = document.documentElement.classList.contains('dark');
      this.iframe.contentWindow?.postMessage(
        createEmbedEnvelope(EMBED_COMMANDS.setTheme, { theme: isDark ? 'dark' : 'light' }),
        this.targetOrigin
      );
    };
    this.themeObserver = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.attributeName === 'class') {
          syncHostTheme();
          break;
        }
      }
    });
    this.themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  }

  private isEventOriginAccepted(event: MessageEvent): boolean {
    if (this.originGuard) {
      return this.originGuard.isAllowed(event.origin);
    }
    if (this.targetOrigin === '*') return true;
    return event.origin === this.targetOrigin;
  }

  private setupMessageListener(): void {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;

    this.boundMessageListener = (event: MessageEvent) => {
      if (!this.isEventOriginAccepted(event)) return;
      if (this.iframe.contentWindow && event.source !== this.iframe.contentWindow) return;

      const message = event.data;
      if (!isValidEmbedMessage(message)) return;

      switch (message.type) {
        case EMBED_EVENTS.onReady:
          this.isReady = true;
          this.project = (message['project'] ?? message['payload']) as Project;
          if (this.initialTokens) {
            this.setTokens(this.initialTokens).catch(() => {});
          }
          this.emit('onReady', this.project);
          break;
        case EMBED_EVENTS.onTestComplete:
          this.emit('onTestComplete', (message['result'] ?? message['payload']) as TestResult);
          break;
        case EMBED_EVENTS.onCodeChange: {
          const payload = (message['payload'] ?? message) as { filePath?: string; path?: string; content?: string };
          const filePath = payload.filePath ?? payload.path ?? '';
          const content = payload.content ?? '';
          this.emit('onCodeChange', filePath, content);
          this.emit('onChange', filePath, content);
          break;
        }
        case EMBED_EVENTS.onFileCreate: {
          const filePath = (message['filePath'] ?? (message['payload'] as any)?.filePath ?? '') as string;
          this.emit('onFileCreate', filePath);
          break;
        }
        case EMBED_EVENTS.onFileDelete: {
          const filePath = (message['filePath'] ?? (message['payload'] as any)?.filePath ?? '') as string;
          this.emit('onFileDelete', filePath);
          break;
        }
        case EMBED_EVENTS.onFileRename: {
          const payload = (message['payload'] ?? message) as { oldPath?: string; newPath?: string };
          this.emit('onFileRename', payload.oldPath ?? '', payload.newPath ?? '');
          break;
        }
        case EMBED_EVENTS.onBuildComplete:
          this.emit('onBuildComplete', message['result'] ?? message['payload']);
          break;
        case EMBED_EVENTS.onError: {
          const err = (message['error'] ?? (message['payload'] as any)?.message ?? 'Unknown embed error') as string;
          this.emit('onError', err);
          break;
        }
        case EMBED_EVENTS.onConsoleLog: {
          const payload = (message['payload'] ?? message) as { level?: string; message?: string };
          this.emit('onConsoleLog', payload.level ?? 'log', payload.message ?? '');
          break;
        }
        case EMBED_EVENTS.onResize: {
          const payload = (message['payload'] ?? message) as { width?: number; height?: number };
          this.emit('onResize', {
            width: Number(payload.width ?? 0),
            height: Number(payload.height ?? 0),
          });
          break;
        }
        case EMBED_EVENTS.onTutorialStepChange: {
          const payload = (message['payload'] ?? message) as EmbedTutorialStepChangePayload;
          this.emit('onTutorialStepChange', payload);
          break;
        }
        case EMBED_EVENTS.onResponse:
          this.handleResponse(message);
          break;
        default:
          break;
      }
    };

    window.addEventListener('message', this.boundMessageListener);
  }

  private handleResponse(message: Record<string, unknown>): void {
    const requestId = message['requestId'] as number;
    const success = Boolean(message['success']);
    const result = message['result'];
    const error = message['error'] as string | undefined;

    const pending = this.pendingRequests.get(requestId);
    if (pending) {
      clearTimeout(pending.timer);
      this.pendingRequests.delete(requestId);
      if (success) {
        pending.resolve(result);
      } else {
        pending.reject(new Error(error || 'Unknown error'));
      }
    }
  }

  private sendMessage<T = any>(type: string, payload: unknown): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const requestId = ++this.messageId;
      const timer = setTimeout(() => {
        if (this.pendingRequests.has(requestId)) {
          this.pendingRequests.delete(requestId);
          reject(new Error(`Request timeout for "${type}"`));
        }
      }, this.requestTimeoutMs);

      this.pendingRequests.set(requestId, { resolve, reject, timer });

      this.iframe.contentWindow?.postMessage(
        createEmbedEnvelope(type, payload, requestId),
        this.targetOrigin
      );
    });
  }

  on<K extends keyof EmbedEvents>(event: K, handler: EventHandler<K>): () => void {
    if (!this.eventHandlers[event]) {
      this.eventHandlers[event] = new Set();
    }
    this.eventHandlers[event]!.add(handler);
    return () => this.off(event, handler);
  }

  off<K extends keyof EmbedEvents>(event: K, handler: EventHandler<K>): void {
    this.eventHandlers[event]?.delete(handler);
  }

  private emit<K extends keyof EmbedEvents>(event: K, ...args: Parameters<EventHandler<K>>): void {
    this.eventHandlers[event]?.forEach((handler) => {
      try {
        (handler as Function)(...args);
      } catch (error) {
        console.error(`Error in embed event handler for ${event}:`, error);
      }
    });
  }

  registerCleanup(cleanup: () => void): void {
    this.cleanupCallbacks.push(cleanup);
  }

  // -------------------------------------------------------------------------
  // F176: Full Embed SDK Control API
  // -------------------------------------------------------------------------

  async getProject(): Promise<Project> {
    if (this.project) return this.project;
    return this.sendMessage<Project>(EMBED_COMMANDS.getProject, {});
  }

  async getFiles(): Promise<Record<string, string>> {
    return this.sendMessage<Record<string, string>>(EMBED_COMMANDS.getFiles, {});
  }

  async setFiles(files: Record<string, string>): Promise<void> {
    return this.sendMessage<void>(EMBED_COMMANDS.setFiles, { files });
  }

  async getFileContent(filePath: string): Promise<string> {
    return this.sendMessage<string>(EMBED_COMMANDS.getFile, { filePath });
  }

  async setFileContent(filePath: string, content: string): Promise<void> {
    return this.sendMessage<void>(EMBED_COMMANDS.setFile, { filePath, content });
  }

  async createFile(filePath: string, content: string = ''): Promise<void> {
    return this.sendMessage<void>(EMBED_COMMANDS.createFile, { filePath, content });
  }

  async deleteFile(filePath: string): Promise<void> {
    return this.sendMessage<void>(EMBED_COMMANDS.deleteFile, { filePath });
  }

  async renameFile(oldPath: string, newPath: string): Promise<void> {
    return this.sendMessage<void>(EMBED_COMMANDS.renameFile, { oldPath, newPath });
  }

  async runTests(filter?: string): Promise<TestResult> {
    return this.sendMessage<TestResult>(EMBED_COMMANDS.runTests, filter ? { filter } : {});
  }

  async buildProject(): Promise<any> {
    return this.sendMessage(EMBED_COMMANDS.build, {});
  }

  async getConfig(): Promise<EmbedConfig> {
    return this.sendMessage<EmbedConfig>(EMBED_COMMANDS.getConfig, {});
  }

  async setConfig(config: Partial<EmbedConfig>): Promise<void> {
    return this.sendMessage<void>(EMBED_COMMANDS.setConfig, { config });
  }

  async focusEditor(filePath?: string): Promise<void> {
    return this.sendMessage<void>(EMBED_COMMANDS.focus, { filePath });
  }

  async setTheme(theme: 'light' | 'dark' | 'auto'): Promise<void> {
    return this.sendMessage<void>(EMBED_COMMANDS.setTheme, { theme });
  }

  async setTokens(tokens: Record<string, string>): Promise<void> {
    return this.sendMessage<void>(EMBED_COMMANDS.setTokens, { tokens });
  }

  async reset(): Promise<void> {
    return this.sendMessage<void>(EMBED_COMMANDS.reset, {});
  }

  async showSolution(filePath?: string): Promise<any> {
    return this.sendMessage(EMBED_COMMANDS.showSolution, filePath ? { filePath } : {});
  }

  isReadyState(): boolean {
    return this.isReady;
  }

  getIframe(): HTMLIFrameElement {
    return this.iframe;
  }

  destroy(): void {
    if (this.boundMessageListener && typeof window !== 'undefined') {
      window.removeEventListener('message', this.boundMessageListener);
      this.boundMessageListener = null;
    }
    this.themeObserver?.disconnect();
    this.themeObserver = null;

    for (const cleanup of this.cleanupCallbacks) {
      try {
        cleanup();
      } catch {
        // Ignore cleanup errors during teardown
      }
    }
    this.cleanupCallbacks = [];

    for (const pending of this.pendingRequests.values()) {
      clearTimeout(pending.timer);
      pending.reject(new Error('EmbedSDK destroyed'));
    }
    this.pendingRequests.clear();
    this.eventHandlers = {};
  }
}

export function createEmbedSDK(options: EmbedSDKOptions): EmbedSDK {
  return new EmbedSDK(options);
}

// ---------------------------------------------------------------------------
// F184: Lazy Loading via IntersectionObserver
// ---------------------------------------------------------------------------

export function observeLazyMount(
  container: HTMLElement,
  onIntersect: () => void,
  options: LazyLoadOptions = {}
): () => void {
  if (typeof IntersectionObserver === 'undefined') {
    onIntersect();
    return () => {};
  }

  let triggered = false;
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting && !triggered) {
          triggered = true;
          observer.disconnect();
          onIntersect();
          break;
        }
      }
    },
    {
      rootMargin: options.rootMargin ?? '200px 0px',
      threshold: options.threshold ?? 0.01,
    }
  );

  observer.observe(container);
  return () => observer.disconnect();
}

// ---------------------------------------------------------------------------
// F185: Click-to-Load Lightweight Placeholder
// ---------------------------------------------------------------------------

export function createClickToLoadPlaceholder(
  container: HTMLElement,
  options: ClickToLoadOptions = {},
  onActivate: () => void
): HTMLElement {
  const isDark = options.theme === 'dark';
  const wrapper = document.createElement('div');
  wrapper.setAttribute('data-prismvue-placeholder', 'true');
  wrapper.style.display = 'flex';
  wrapper.style.flexDirection = 'column';
  wrapper.style.alignItems = 'center';
  wrapper.style.justifyContent = 'center';
  wrapper.style.gap = '12px';
  wrapper.style.width = '100%';
  wrapper.style.minHeight = options.height ?? '320px';
  wrapper.style.padding = '24px';
  wrapper.style.boxSizing = 'border-box';
  wrapper.style.borderRadius = '8px';
  wrapper.style.border = isDark ? '1px solid #334155' : '1px solid #cbd5e1';
  wrapper.style.background = isDark ? '#0f172a' : '#f8fafc';
  wrapper.style.color = isDark ? '#f1f5f9' : '#0f172a';
  wrapper.style.fontFamily = 'system-ui, -apple-system, sans-serif';
  wrapper.style.textAlign = 'center';

  if (options.previewImageUrl) {
    const img = document.createElement('img');
    img.src = options.previewImageUrl;
    img.alt = options.title ?? 'PrismVue Playground Preview';
    img.style.maxWidth = '100%';
    img.style.maxHeight = '220px';
    img.style.borderRadius = '6px';
    wrapper.appendChild(img);
  }

  const title = document.createElement('div');
  title.textContent = options.title ?? 'Interactive PrismVue Playground';
  title.style.fontSize = '16px';
  title.style.fontWeight = '600';
  wrapper.appendChild(title);

  if (options.description) {
    const desc = document.createElement('div');
    desc.textContent = options.description;
    desc.style.fontSize = '13px';
    desc.style.opacity = '0.8';
    wrapper.appendChild(desc);
  }

  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = options.buttonLabel ?? 'Load Interactive Playground';
  button.setAttribute('data-prismvue-load-btn', 'true');
  button.style.padding = '10px 18px';
  button.style.borderRadius = '6px';
  button.style.border = 'none';
  button.style.cursor = 'pointer';
  button.style.fontWeight = '600';
  button.style.fontSize = '14px';
  button.style.background = '#42b883';
  button.style.color = '#052e16';

  const handleClick = () => {
    button.removeEventListener('click', handleClick);
    if (wrapper.parentNode) {
      wrapper.parentNode.removeChild(wrapper);
    }
    onActivate();
  };

  button.addEventListener('click', handleClick);
  wrapper.appendChild(button);
  container.appendChild(wrapper);

  return wrapper;
}

// ---------------------------------------------------------------------------
// F186: Auto-Resize Iframe Based on Content Height
// ---------------------------------------------------------------------------

export function setupIframeAutoResize(
  iframe: HTMLIFrameElement,
  sdk: EmbedSDK,
  options: AutoResizeOptions = {}
): () => void {
  const minHeight = options.minHeight ?? 200;
  const maxHeight = options.maxHeight ?? 2400;

  return sdk.on('onResize', ({ height }) => {
    if (!Number.isFinite(height) || height <= 0) return;
    const clamped = Math.max(minHeight, Math.min(maxHeight, Math.round(height)));
    iframe.style.height = `${clamped}px`;
  });
}

// ---------------------------------------------------------------------------
// Iframe Builder & mountEmbed
// ---------------------------------------------------------------------------

function extractUrlParamsFromOptions(config: MountEmbedOptions): EmbedUrlParams {
  const params: EmbedUrlParams = {};
  if (config.view) params.view = config.view;
  if (config.file) params.file = config.file;
  if (config.line !== undefined) params.line = config.line;
  if (config.highlight) {
    const ranges = parseHighlightRanges(config.highlight as string | number[]);
    if (ranges.length > 0) params.highlight = ranges;
  }
  if (config.hideFiles) params.hideFiles = config.hideFiles;
  if (config.initialTabs) params.initialTabs = config.initialTabs;
  if (config.theme) params.theme = config.theme;
  if (config.readonly !== undefined) params.readonly = config.readonly;
  if (config.autorun) params.autorun = config.autorun;
  if (config.tokens) params.tokens = config.tokens;
  if (config.showToolbar !== undefined) params.showToolbar = config.showToolbar;
  if (config.height) params.height = config.height;
  if (typeof config.tutorial === 'boolean') params.tutorial = config.tutorial;
  if (config.openInPrismVue !== undefined) params.openInPrismVue = config.openInPrismVue;
  return params;
}

export function createEmbedIframe(
  projectId: string,
  config: MountEmbedOptions = {},
  container: HTMLElement = document.body
): HTMLIFrameElement {
  const urlParams = extractUrlParamsFromOptions(config);
  const src = config.statelessProject
    ? buildStatelessEmbedUrl(config.statelessProject, config.baseUrl ?? '', urlParams)
    : buildEmbedUrl(projectId, urlParams, config.baseUrl ?? '');

  const iframe = document.createElement('iframe');
  iframe.src = src;
  iframe.style.width = '100%';
  iframe.style.height = config.height || '600px';
  iframe.style.border = 'none';
  iframe.style.borderRadius = '8px';
  iframe.allow = 'clipboard-read; clipboard-write';
  iframe.sandbox?.add?.('allow-scripts', 'allow-same-origin', 'allow-forms', 'allow-modals');

  if (config.tokens) {
    applyEmbedTokensToElement(iframe, config.tokens);
  }

  container.appendChild(iframe);
  return iframe;
}

export async function mountEmbed(
  projectId: string,
  container: HTMLElement,
  config: MountEmbedOptions = {}
): Promise<EmbedSDK> {
  const timeoutMs = config.timeoutMs ?? 30000;

  const activateMount = (): Promise<EmbedSDK> => {
    const iframe = createEmbedIframe(projectId, config, container);

    return new Promise<EmbedSDK>((resolve, reject) => {
      const sdk = new EmbedSDK({
        iframe,
        targetOrigin: config.targetOrigin,
        allowedOrigins: config.allowedOrigins,
        tokens: config.tokens,
        autoSyncDarkClass: config.autoSyncDarkClass,
      });

      if (config.autoResize) {
        const resizeOpts = typeof config.autoResize === 'object' ? config.autoResize : {};
        const stopResize = setupIframeAutoResize(iframe, sdk, resizeOpts);
        sdk.registerCleanup(stopResize);
      }

      if (config.onChange) sdk.on('onChange', config.onChange);
      if (config.onTestComplete) sdk.on('onTestComplete', config.onTestComplete);
      if (config.onBuildComplete) sdk.on('onBuildComplete', config.onBuildComplete);
      if (config.onResize) sdk.on('onResize', config.onResize);

      let settled = false;
      const timer = setTimeout(() => {
        if (!settled && !sdk.isReadyState()) {
          settled = true;
          offReady();
          offError();
          reject(new Error('Embed SDK initialization timeout'));
        }
      }, timeoutMs);

      const offReady = sdk.on('onReady', (project) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        offReady();
        offError();
        config.onReady?.(project);
        resolve(sdk);
      });

      const offError = sdk.on('onError', (error) => {
        config.onError?.(error);
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        offReady();
        offError();
        reject(new Error(error));
      });
    });
  };

  if (config.clickToLoad) {
    const placeholderOpts: ClickToLoadOptions =
      typeof config.clickToLoad === 'object'
        ? { height: config.height, ...config.clickToLoad }
        : { height: config.height, theme: config.theme === 'dark' ? 'dark' : 'light' };

    return new Promise<EmbedSDK>((resolve, reject) => {
      createClickToLoadPlaceholder(container, placeholderOpts, () => {
        activateMount().then(resolve, reject);
      });
    });
  }

  if (config.lazy) {
    const lazyOpts: LazyLoadOptions = typeof config.lazy === 'object' ? config.lazy : {};
    return new Promise<EmbedSDK>((resolve, reject) => {
      observeLazyMount(
        container,
        () => {
          activateMount().then(resolve, reject);
        },
        lazyOpts
      );
    });
  }

  return activateMount();
}
