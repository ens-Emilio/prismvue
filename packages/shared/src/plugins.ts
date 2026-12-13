import { OSS_DEFAULT_CAPABILITIES, type PrismCapabilities } from './capabilities.js';
import {
  PluginManifestSchema,
  type BuildResult,
  type Diagnostic,
  type PluginManifest,
  type Project,
  type TestResult,
} from './schemas.js';
import { DEFAULT_WORKSPACE_SETTINGS, type WorkspaceSettings } from './settings.js';

export type PluginPanelLocation = 'sidebar' | 'bottom' | 'right';

export interface PluginPanelContribution {
  id: string;
  title: string;
  location: PluginPanelLocation;
  icon?: string;
  order?: number;
  render?: () => string | unknown;
}

export interface PluginCommandContribution {
  id: string;
  title: string;
  category?: string;
  keybinding?: string;
  handler: (args?: Record<string, unknown>) => void | Promise<void>;
}

export interface PluginThemeContribution {
  id: string;
  name: string;
  type: 'light' | 'dark';
  tokens: Record<string, string>;
}

export interface PluginHookPayloads {
  onProjectLoad: { project: Project };
  onFileChange: { path: string; content: string };
  onFileSave: { path: string; content: string };
  onCompile: { file: string; durationMs: number; diagnostics: Diagnostic[] };
  onBuild: { result: BuildResult };
  onTestComplete: { result: TestResult };
  onError: { source: string; error: Error };
}

export type PluginHookName = keyof PluginHookPayloads;

export type PluginHookHandler<K extends PluginHookName> = (
  payload: PluginHookPayloads[K]
) => void | Promise<void>;

export interface PluginDisposable {
  dispose(): void;
}

export interface PluginLogger {
  info(message: string, meta?: Record<string, unknown>): void;
  warn(message: string, meta?: Record<string, unknown>): void;
  error(message: string, meta?: Record<string, unknown>): void;
}

export interface PluginContext {
  readonly pluginId: string;
  readonly capabilities: PrismCapabilities;
  readonly logger: PluginLogger;
  registerPanel(panel: PluginPanelContribution): PluginDisposable;
  registerCommand(command: PluginCommandContribution): PluginDisposable;
  registerTheme(theme: PluginThemeContribution): PluginDisposable;
  registerHook<K extends PluginHookName>(
    hook: K,
    handler: PluginHookHandler<K>
  ): PluginDisposable;
  getSettings(): WorkspaceSettings;
  emitEvent(event: string, payload?: unknown): void;
  onEvent(event: string, listener: (payload: unknown) => void): PluginDisposable;
}

export interface PrismPlugin {
  readonly manifest: PluginManifest;
  activate(ctx: PluginContext): void | Promise<void>;
  deactivate?(): void | Promise<void>;
}

export type PluginStatus = 'registered' | 'active' | 'disabled' | 'error';

export interface RegisteredPluginRecord {
  plugin: PrismPlugin;
  status: PluginStatus;
  lastError?: string;
  activatedAt?: number;
}

export interface PluginRegistryOptions {
  capabilities?: PrismCapabilities;
  getSettings?: () => WorkspaceSettings;
  logger?: PluginLogger;
}

const defaultLogger: PluginLogger = {
  info: () => {},
  warn: () => {},
  error: () => {},
};

/**
 * Manages registration, safe lifecycle activation/deactivation, UI contributions
 * (panels, commands, themes), and lifecycle hooks for PrismVue plugins.
 */
export class PluginRegistry {
  private readonly records = new Map<string, RegisteredPluginRecord>();
  private readonly disposablesByPlugin = new Map<string, Set<PluginDisposable>>();
  private readonly panels = new Map<string, PluginPanelContribution & { pluginId: string }>();
  private readonly commands = new Map<string, PluginCommandContribution & { pluginId: string }>();
  private readonly themes = new Map<string, PluginThemeContribution & { pluginId: string }>();
  private readonly hooks = new Map<
    PluginHookName,
    Map<string, Set<PluginHookHandler<PluginHookName>>>
  >();
  private readonly eventListeners = new Map<string, Set<(payload: unknown) => void>>();

  private readonly capabilities: PrismCapabilities;
  private readonly getSettingsFn: () => WorkspaceSettings;
  private readonly logger: PluginLogger;

  constructor(options: PluginRegistryOptions = {}) {
    this.capabilities = options.capabilities ?? OSS_DEFAULT_CAPABILITIES;
    this.getSettingsFn = options.getSettings ?? (() => DEFAULT_WORKSPACE_SETTINGS);
    this.logger = options.logger ?? defaultLogger;
  }

  register(plugin: PrismPlugin): void {
    const validatedManifest = PluginManifestSchema.parse(plugin.manifest);
    if (this.records.has(validatedManifest.id)) {
      throw new Error(`Plugin "${validatedManifest.id}" is already registered`);
    }
    this.records.set(validatedManifest.id, {
      plugin: { ...plugin, manifest: validatedManifest },
      status: 'registered',
    });
  }

  async unregister(pluginId: string): Promise<void> {
    const record = this.records.get(pluginId);
    if (!record) return;
    if (record.status === 'active') {
      await this.deactivate(pluginId);
    }
    this.records.delete(pluginId);
  }

  async activate(pluginId: string): Promise<boolean> {
    const record = this.records.get(pluginId);
    if (!record) {
      throw new Error(`Plugin "${pluginId}" is not registered`);
    }
    if (record.status === 'active') {
      return true;
    }

    const disposables = new Set<PluginDisposable>();
    this.disposablesByPlugin.set(pluginId, disposables);
    const ctx = this.createContext(pluginId, disposables);

    try {
      await record.plugin.activate(ctx);
      record.status = 'active';
      record.lastError = undefined;
      record.activatedAt = Date.now();
      return true;
    } catch (error) {
      this.cleanupPluginDisposables(pluginId);
      record.status = 'error';
      record.lastError = error instanceof Error ? error.message : String(error);
      this.logger.error(`Failed to activate plugin "${pluginId}": ${record.lastError}`);
      return false;
    }
  }

  async deactivate(pluginId: string): Promise<boolean> {
    const record = this.records.get(pluginId);
    if (!record) return false;
    if (record.status !== 'active') {
      this.cleanupPluginDisposables(pluginId);
      record.status = 'disabled';
      return true;
    }

    try {
      await record.plugin.deactivate?.();
      record.lastError = undefined;
    } catch (error) {
      record.lastError = error instanceof Error ? error.message : String(error);
      this.logger.error(`Error while deactivating plugin "${pluginId}": ${record.lastError}`);
    } finally {
      this.cleanupPluginDisposables(pluginId);
      record.status = 'disabled';
      record.activatedAt = undefined;
    }
    return true;
  }

  async activateAll(): Promise<Record<string, boolean>> {
    const results: Record<string, boolean> = {};
    for (const pluginId of this.records.keys()) {
      results[pluginId] = await this.activate(pluginId);
    }
    return results;
  }

  async deactivateAll(): Promise<void> {
    for (const pluginId of this.records.keys()) {
      await this.deactivate(pluginId);
    }
  }

  getPlugin(pluginId: string): RegisteredPluginRecord | undefined {
    return this.records.get(pluginId);
  }

  getStatus(pluginId: string): PluginStatus | undefined {
    return this.records.get(pluginId)?.status;
  }

  listPlugins(): Array<{ manifest: PluginManifest; status: PluginStatus; lastError?: string }> {
    return Array.from(this.records.values()).map((r) => ({
      manifest: r.plugin.manifest,
      status: r.status,
      lastError: r.lastError,
    }));
  }

  getPanels(location?: PluginPanelLocation): Array<PluginPanelContribution & { pluginId: string }> {
    const all = Array.from(this.panels.values());
    const filtered = location ? all.filter((p) => p.location === location) : all;
    return filtered.sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
  }

  getCommands(): Array<PluginCommandContribution & { pluginId: string }> {
    return Array.from(this.commands.values());
  }

  async executeCommand(commandId: string, args?: Record<string, unknown>): Promise<void> {
    const command = this.commands.get(commandId);
    if (!command) {
      throw new Error(`Command "${commandId}" is not registered`);
    }
    await command.handler(args);
  }

  getThemes(): Array<PluginThemeContribution & { pluginId: string }> {
    return Array.from(this.themes.values());
  }

  getTheme(themeId: string): (PluginThemeContribution & { pluginId: string }) | undefined {
    return this.themes.get(themeId);
  }

  async runHook<K extends PluginHookName>(
    hook: K,
    payload: PluginHookPayloads[K]
  ): Promise<Array<{ pluginId: string; error: string }>> {
    const errors: Array<{ pluginId: string; error: string }> = [];
    const byPlugin = this.hooks.get(hook);
    if (!byPlugin) return errors;

    for (const [pluginId, handlers] of byPlugin.entries()) {
      for (const handler of handlers) {
        try {
          await (handler as PluginHookHandler<K>)(payload);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          errors.push({ pluginId, error: message });
          this.logger.error(`Hook "${hook}" failed in plugin "${pluginId}": ${message}`);
        }
      }
    }
    return errors;
  }

  private createContext(pluginId: string, disposables: Set<PluginDisposable>): PluginContext {
    const track = (disposable: PluginDisposable): PluginDisposable => {
      disposables.add(disposable);
      return {
        dispose: () => {
          disposable.dispose();
          disposables.delete(disposable);
        },
      };
    };

    const pluginLogger: PluginLogger = {
      info: (message, meta) => this.logger.info(`[${pluginId}] ${message}`, meta),
      warn: (message, meta) => this.logger.warn(`[${pluginId}] ${message}`, meta),
      error: (message, meta) => this.logger.error(`[${pluginId}] ${message}`, meta),
    };

    return {
      pluginId,
      capabilities: this.capabilities,
      logger: pluginLogger,
      registerPanel: (panel) => {
        if (this.panels.has(panel.id)) {
          throw new Error(`Panel "${panel.id}" is already registered`);
        }
        this.panels.set(panel.id, { ...panel, pluginId });
        return track({
          dispose: () => {
            this.panels.delete(panel.id);
          },
        });
      },
      registerCommand: (command) => {
        if (this.commands.has(command.id)) {
          throw new Error(`Command "${command.id}" is already registered`);
        }
        this.commands.set(command.id, { ...command, pluginId });
        return track({
          dispose: () => {
            this.commands.delete(command.id);
          },
        });
      },
      registerTheme: (theme) => {
        if (this.themes.has(theme.id)) {
          throw new Error(`Theme "${theme.id}" is already registered`);
        }
        this.themes.set(theme.id, { ...theme, pluginId });
        return track({
          dispose: () => {
            this.themes.delete(theme.id);
          },
        });
      },
      registerHook: (hook, handler) => {
        let byPlugin = this.hooks.get(hook);
        if (!byPlugin) {
          byPlugin = new Map();
          this.hooks.set(hook, byPlugin);
        }
        let handlers = byPlugin.get(pluginId);
        if (!handlers) {
          handlers = new Set();
          byPlugin.set(pluginId, handlers);
        }
        const typedHandler = handler as PluginHookHandler<PluginHookName>;
        handlers.add(typedHandler);
        return track({
          dispose: () => {
            handlers?.delete(typedHandler);
            if (handlers && handlers.size === 0) {
              byPlugin?.delete(pluginId);
            }
          },
        });
      },
      getSettings: () => this.getSettingsFn(),
      emitEvent: (event, payload) => {
        const listeners = this.eventListeners.get(event);
        if (!listeners) return;
        for (const listener of listeners) {
          try {
            listener(payload);
          } catch (error) {
            pluginLogger.error(
              `Event listener for "${event}" failed: ${
                error instanceof Error ? error.message : String(error)
              }`
            );
          }
        }
      },
      onEvent: (event, listener) => {
        let listeners = this.eventListeners.get(event);
        if (!listeners) {
          listeners = new Set();
          this.eventListeners.set(event, listeners);
        }
        listeners.add(listener);
        return track({
          dispose: () => {
            listeners?.delete(listener);
            if (listeners && listeners.size === 0) {
              this.eventListeners.delete(event);
            }
          },
        });
      },
    };
  }

  private cleanupPluginDisposables(pluginId: string): void {
    const disposables = this.disposablesByPlugin.get(pluginId);
    if (!disposables) return;
    for (const disposable of disposables) {
      try {
        disposable.dispose();
      } catch {
        // Ignore cleanup errors during teardown
      }
    }
    disposables.clear();
    this.disposablesByPlugin.delete(pluginId);
  }
}
