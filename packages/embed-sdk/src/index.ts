import type { EmbedConfig, TestResult, Project } from '@prismvue/shared';

export interface EmbedSDKOptions {
  iframe: HTMLIFrameElement;
  targetOrigin?: string;
  tokens?: Record<string, string>;
  autoSyncDarkClass?: boolean;
}

export interface EmbedEvents {
  onReady: (project: Project) => void;
  onTestComplete: (result: TestResult) => void;
  onCodeChange: (filePath: string, content: string) => void;
  onFileCreate: (filePath: string) => void;
  onFileDelete: (filePath: string) => void;
  onFileRename: (oldPath: string, newPath: string) => void;
  onBuildComplete: (result: any) => void;
  onError: (error: string) => void;
  onConsoleLog: (level: string, message: string) => void;
}

type EventHandler<K extends keyof EmbedEvents> = EmbedEvents[K];

export class EmbedSDK {
  private iframe: HTMLIFrameElement;
  private targetOrigin: string;
  private messageId = 0;
  private pendingRequests = new Map<number, { resolve: (value: any) => void; reject: (error: Error) => void }>();
  private eventHandlers: Partial<Record<keyof EmbedEvents, Set<Function>>> = {};
  private isReady = false;
  private project: Project | null = null;
  private themeObserver: MutationObserver | null = null;
  private initialTokens?: Record<string, string>;

  constructor(options: EmbedSDKOptions) {
    this.iframe = options.iframe;
    this.targetOrigin = options.targetOrigin || '*';
    this.initialTokens = options.tokens;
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
        { type: 'embed:set-theme', payload: { theme: isDark ? 'dark' : 'light' } },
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

  private setupMessageListener(): void {
    window.addEventListener('message', (event) => {
      if (event.origin !== this.targetOrigin && this.targetOrigin !== '*') return;
      if (event.source !== this.iframe.contentWindow) return;

      const message = event.data;
      if (!message || !message.type) return;

      switch (message.type) {
        case 'embed:ready':
          this.isReady = true;
          this.project = message.project;
          if (this.initialTokens) {
            this.setTokens(this.initialTokens).catch(() => {});
          }
          this.emit('onReady', message.project);
          break;
        case 'embed:test-complete':
          this.emit('onTestComplete', message.result);
          break;
        case 'embed:code-change':
          this.emit('onCodeChange', message.filePath, message.content);
          break;
        case 'embed:file-create':
          this.emit('onFileCreate', message.filePath);
          break;
        case 'embed:file-delete':
          this.emit('onFileDelete', message.filePath);
          break;
        case 'embed:file-rename':
          this.emit('onFileRename', message.oldPath, message.newPath);
          break;
        case 'embed:build-complete':
          this.emit('onBuildComplete', message.result);
          break;
        case 'embed:error':
          this.emit('onError', message.error);
          break;
        case 'embed:console':
          this.emit('onConsoleLog', message.level, message.message);
          break;
        case 'embed:response':
          this.handleResponse(message);
          break;
        default:
          break;
      }
    });
  }

  private handleResponse(message: any): void {
    const { requestId, success, result, error } = message;
    const pending = this.pendingRequests.get(requestId);
    if (pending) {
      this.pendingRequests.delete(requestId);
      if (success) {
        pending.resolve(result);
      } else {
        pending.reject(new Error(error || 'Unknown error'));
      }
    }
  }

  private sendMessage(type: string, payload: any): Promise<any> {
    return new Promise((resolve, reject) => {
      const requestId = ++this.messageId;
      this.pendingRequests.set(requestId, { resolve, reject });

      this.iframe.contentWindow?.postMessage(
        { type, payload, requestId },
        this.targetOrigin
      );

      setTimeout(() => {
        if (this.pendingRequests.has(requestId)) {
          this.pendingRequests.delete(requestId);
          reject(new Error('Request timeout'));
        }
      }, 10000);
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

  async getProject(): Promise<Project> {
    if (this.project) return this.project;
    return this.sendMessage('embed:get-project', {});
  }

  async getFileContent(filePath: string): Promise<string> {
    return this.sendMessage('embed:get-file', { filePath });
  }

  async setFileContent(filePath: string, content: string): Promise<void> {
    return this.sendMessage('embed:set-file', { filePath, content });
  }

  async createFile(filePath: string, content: string = ''): Promise<void> {
    return this.sendMessage('embed:create-file', { filePath, content });
  }

  async deleteFile(filePath: string): Promise<void> {
    return this.sendMessage('embed:delete-file', { filePath });
  }

  async renameFile(oldPath: string, newPath: string): Promise<void> {
    return this.sendMessage('embed:rename-file', { oldPath, newPath });
  }

  async runTests(): Promise<any> {
    return this.sendMessage('embed:run-tests', {});
  }

  async buildProject(): Promise<any> {
    return this.sendMessage('embed:build', {});
  }

  async getConfig(): Promise<EmbedConfig> {
    return this.sendMessage('embed:get-config', {});
  }

  async setConfig(config: Partial<EmbedConfig>): Promise<void> {
    return this.sendMessage('embed:set-config', { config });
  }

  async focusEditor(filePath?: string): Promise<void> {
    return this.sendMessage('embed:focus', { filePath });
  }

  async setTheme(theme: 'light' | 'dark' | 'auto'): Promise<void> {
    return this.sendMessage('embed:set-theme', { theme });
  }

  async setTokens(tokens: Record<string, string>): Promise<void> {
    return this.sendMessage('embed:set-tokens', { tokens });
  }

  isReadyState(): boolean {
    return this.isReady;
  }

  getIframe(): HTMLIFrameElement {
    return this.iframe;
  }

  destroy(): void {
    this.themeObserver?.disconnect();
    this.themeObserver = null;
    this.eventHandlers = {};
    this.pendingRequests.clear();
  }
}

export function createEmbedSDK(options: EmbedSDKOptions): EmbedSDK {
  return new EmbedSDK(options);
}

export function createEmbedIframe(
  projectId: string,
  config: Partial<EmbedConfig> = {},
  container: HTMLElement = document.body
): HTMLIFrameElement {
  const params = new URLSearchParams();
  Object.entries(config).forEach(([key, value]) => {
    if (value !== undefined) params.set(key, String(value));
  });

  const iframe = document.createElement('iframe');
  iframe.src = `/embed/${projectId}?${params.toString()}`;
  iframe.style.width = '100%';
  iframe.style.height = config.height || '600px';
  iframe.style.border = 'none';
  iframe.style.borderRadius = '8px';
  iframe.allow = 'clipboard-read; clipboard-write';
  iframe.sandbox.add('allow-scripts', 'allow-same-origin', 'allow-forms', 'allow-modals');

  container.appendChild(iframe);
  return iframe;
}

export async function mountEmbed(
  projectId: string,
  container: HTMLElement,
  config: Partial<EmbedConfig> = {}
): Promise<EmbedSDK> {
  const iframe = createEmbedIframe(projectId, config, container);
  
  return new Promise((resolve, reject) => {
    const sdk = new EmbedSDK({ iframe });
    
    const cleanup = sdk.on('onReady', () => {
      cleanup();
      resolve(sdk);
    });

    sdk.on('onError', (error) => {
      cleanup();
      reject(new Error(error));
    });

    setTimeout(() => {
      if (!sdk.isReadyState()) {
        cleanup();
        reject(new Error('Embed SDK initialization timeout'));
      }
    }, 30000);
  });
}