import { createProjectId } from '@prismvue/shared';
import {
  cloneFileMap,
  normalizePath,
  type FileSystemEvent,
  type Project,
  type VirtualFile,
} from './types';

// ============================================================================
// F044: Storage Quota & Old Cache Cleanup
// ============================================================================

export interface StorageQuotaInfo {
  usageBytes: number;
  quotaBytes: number;
  usageRatio: number;
  availableBytes: number;
  isWarning: boolean;
  isCritical: boolean;
}

export interface CacheEntryMeta {
  key: string;
  sizeBytes: number;
  lastAccessedAt: number;
  pinned?: boolean;
}

export interface StorageQuotaManagerOptions {
  warningThreshold?: number;
  criticalThreshold?: number;
  fallbackQuotaBytes?: number;
  estimateFn?: () => Promise<{ usage?: number; quota?: number }>;
}

/**
 * F044: Monitors browser storage quota and plans/executes LRU + age-based cache cleanup.
 */
export class StorageQuotaManager {
  private readonly warningThreshold: number;
  private readonly criticalThreshold: number;
  private readonly fallbackQuotaBytes: number;
  private readonly estimateFn?: () => Promise<{ usage?: number; quota?: number }>;

  constructor(options?: StorageQuotaManagerOptions) {
    this.warningThreshold = options?.warningThreshold ?? 0.75;
    this.criticalThreshold = options?.criticalThreshold ?? 0.9;
    this.fallbackQuotaBytes = options?.fallbackQuotaBytes ?? 512 * 1024 * 1024;
    this.estimateFn = options?.estimateFn;
  }

  async getQuotaInfo(): Promise<StorageQuotaInfo> {
    let usageBytes = 0;
    let quotaBytes = this.fallbackQuotaBytes;

    if (this.estimateFn) {
      const est = await this.estimateFn();
      usageBytes = est.usage ?? 0;
      quotaBytes = est.quota ?? this.fallbackQuotaBytes;
    } else if (
      typeof navigator !== 'undefined' &&
      navigator.storage &&
      typeof navigator.storage.estimate === 'function'
    ) {
      const est = await navigator.storage.estimate();
      usageBytes = est.usage ?? 0;
      quotaBytes = est.quota ?? this.fallbackQuotaBytes;
    }

    const safeQuota = Math.max(quotaBytes, 1);
    const usageRatio = Math.min(usageBytes / safeQuota, 1);
    const availableBytes = Math.max(quotaBytes - usageBytes, 0);

    return {
      usageBytes,
      quotaBytes,
      usageRatio,
      availableBytes,
      isWarning: usageRatio >= this.warningThreshold,
      isCritical: usageRatio >= this.criticalThreshold,
    };
  }

  planCleanup<T extends CacheEntryMeta>(
    entries: T[],
    options: { targetFreeBytes?: number; maxAgeMs?: number; now?: number }
  ): { toEvict: T[]; freedBytes: number } {
    const now = options.now ?? Date.now();
    const targetFreeBytes = options.targetFreeBytes ?? 0;
    const maxAgeMs = options.maxAgeMs;

    const candidates = entries
      .filter((e) => !e.pinned)
      .sort((a, b) => a.lastAccessedAt - b.lastAccessedAt);

    const toEvict: T[] = [];
    const evictedKeys = new Set<string>();
    let freedBytes = 0;

    if (maxAgeMs !== undefined) {
      for (const entry of candidates) {
        if (now - entry.lastAccessedAt > maxAgeMs) {
          toEvict.push(entry);
          evictedKeys.add(entry.key);
          freedBytes += entry.sizeBytes;
        }
      }
    }

    if (freedBytes < targetFreeBytes) {
      for (const entry of candidates) {
        if (evictedKeys.has(entry.key)) continue;
        toEvict.push(entry);
        evictedKeys.add(entry.key);
        freedBytes += entry.sizeBytes;
        if (freedBytes >= targetFreeBytes) break;
      }
    }

    return { toEvict, freedBytes };
  }

  async evictOldEntries<T extends CacheEntryMeta>(
    entries: T[],
    options: {
      targetFreeBytes?: number;
      maxAgeMs?: number;
      now?: number;
      onEvict?: (entry: T) => void | Promise<void>;
    }
  ): Promise<{ evicted: T[]; remaining: T[]; freedBytes: number }> {
    const { toEvict, freedBytes } = this.planCleanup(entries, options);
    const evictKeys = new Set(toEvict.map((e) => e.key));

    if (options.onEvict) {
      for (const item of toEvict) {
        await options.onEvict(item);
      }
    }

    const remaining = entries.filter((e) => !evictKeys.has(e.key));
    return { evicted: toEvict, remaining, freedBytes };
  }
}

// ============================================================================
// F045 & F046: Multi-Workspace Switcher & Local Workspace Fork
// ============================================================================

export interface WorkspaceRecord {
  id: string;
  name: string;
  project: Project;
  files: Map<string, VirtualFile>;
  createdAt: number;
  updatedAt: number;
  forkedFromId?: string;
}

export interface CreateWorkspaceInput {
  id?: string;
  name: string;
  project?: Partial<Project>;
  files?: Map<string, VirtualFile>;
}

/**
 * F046: Creates an isolated local fork of a WorkspaceRecord with deep-cloned files.
 */
export function forkWorkspace(
  source: WorkspaceRecord,
  newName?: string,
  now: number = Date.now()
): WorkspaceRecord {
  const newId = createProjectId();
  const title = newName?.trim() || `${source.name} (Fork)`;
  const iso = new Date(now).toISOString();

  return {
    id: newId,
    name: title,
    project: {
      ...source.project,
      id: newId,
      title,
      dependencies: { ...source.project.dependencies },
      files: { ...source.project.files },
      createdAt: iso,
      updatedAt: iso,
    },
    files: cloneFileMap(source.files),
    createdAt: now,
    updatedAt: now,
    forkedFromId: source.id,
  };
}

/**
 * F045 & F046: Manages multiple local workspaces with switching and local forking.
 */
export class WorkspaceManager {
  private workspaces = new Map<string, WorkspaceRecord>();
  private activeId: string | null = null;
  private switchListeners = new Set<(workspace: WorkspaceRecord | undefined) => void>();

  create(input: CreateWorkspaceInput): WorkspaceRecord {
    const now = Date.now();
    const id = input.id || createProjectId();
    const iso = new Date(now).toISOString();

    const files = input.files ? cloneFileMap(input.files) : new Map<string, VirtualFile>();
    const filesRecord: Record<string, string> = {};
    for (const [p, f] of files.entries()) {
      if (!f.isDirectory) filesRecord[normalizePath(p)] = f.content;
    }

    const project: Project = {
      id,
      title: input.project?.title ?? input.name,
      ownerId: input.project?.ownerId ?? 'local',
      visibility: input.project?.visibility ?? 'private',
      templateBase: input.project?.templateBase ?? 'vue3-ts',
      dependencies: { ...(input.project?.dependencies ?? { vue: '^3.5.0' }) },
      files: input.project?.files ?? filesRecord,
      createdAt: input.project?.createdAt ?? iso,
      updatedAt: input.project?.updatedAt ?? iso,
    };

    const record: WorkspaceRecord = {
      id,
      name: input.name,
      project,
      files,
      createdAt: now,
      updatedAt: now,
    };

    this.workspaces.set(id, record);
    if (this.activeId === null) {
      this.activeId = id;
    }
    return record;
  }

  list(): WorkspaceRecord[] {
    return Array.from(this.workspaces.values()).sort((a, b) => b.updatedAt - a.updatedAt);
  }

  get(id: string): WorkspaceRecord | undefined {
    return this.workspaces.get(id);
  }

  getActive(): WorkspaceRecord | undefined {
    return this.activeId ? this.workspaces.get(this.activeId) : undefined;
  }

  switch(id: string): WorkspaceRecord {
    const target = this.workspaces.get(id);
    if (!target) {
      throw new Error(`Workspace "${id}" not found`);
    }
    this.activeId = id;
    target.updatedAt = Date.now();
    this.emitSwitch(target);
    return target;
  }

  delete(id: string): boolean {
    if (!this.workspaces.has(id)) return false;
    this.workspaces.delete(id);

    if (this.activeId === id) {
      const next = this.list()[0];
      this.activeId = next?.id ?? null;
      this.emitSwitch(next);
    }
    return true;
  }

  forkWorkspace(sourceId: string, newName?: string): WorkspaceRecord {
    const source = this.workspaces.get(sourceId);
    if (!source) {
      throw new Error(`Cannot fork: workspace "${sourceId}" not found`);
    }
    const forked = forkWorkspace(source, newName);
    this.workspaces.set(forked.id, forked);
    return forked;
  }

  onSwitch(listener: (workspace: WorkspaceRecord | undefined) => void): () => void {
    this.switchListeners.add(listener);
    return () => {
      this.switchListeners.delete(listener);
    };
  }

  private emitSwitch(workspace: WorkspaceRecord | undefined): void {
    for (const listener of this.switchListeners) {
      listener(workspace);
    }
  }
}

// ============================================================================
// F047: Configurable Auto-Save Controller
// ============================================================================

export type AutoSaveMode = 'instant' | 'afterDelay' | 'manual';

export interface AutoSaveConfig {
  mode: AutoSaveMode;
  delayMs: number;
}

/**
 * F047: Configurable auto-save controller supporting `'instant'`, `'afterDelay'`, and `'manual'` modes.
 */
export class AutoSaveController {
  private mode: AutoSaveMode;
  private delayMs: number;
  private readonly saveFn: (dirtyPaths: string[]) => void | Promise<void>;
  private dirtyPaths = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    saveFn: (dirtyPaths: string[]) => void | Promise<void>,
    config?: Partial<AutoSaveConfig>
  ) {
    this.saveFn = saveFn;
    this.mode = config?.mode ?? 'afterDelay';
    this.delayMs = config?.delayMs ?? 1000;
  }

  getConfig(): AutoSaveConfig {
    return { mode: this.mode, delayMs: this.delayMs };
  }

  setMode(mode: AutoSaveMode): void {
    this.mode = mode;
    if (mode === 'manual') {
      this.clearTimer();
    } else if (mode === 'instant' && this.dirtyPaths.size > 0) {
      void this.flush();
    }
  }

  setDelay(delayMs: number): void {
    this.delayMs = Math.max(0, delayMs);
  }

  notifyChange(path: string): void {
    this.dirtyPaths.add(normalizePath(path));

    if (this.mode === 'manual') {
      return;
    }

    if (this.mode === 'instant') {
      void this.flush();
      return;
    }

    this.clearTimer();
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush();
    }, this.delayMs);
  }

  async flush(): Promise<void> {
    this.clearTimer();
    if (this.dirtyPaths.size === 0) return;

    const batch = Array.from(this.dirtyPaths);
    this.dirtyPaths.clear();
    await this.saveFn(batch);
  }

  getDirtyPaths(): string[] {
    return Array.from(this.dirtyPaths);
  }

  hasPendingChanges(): boolean {
    return this.dirtyPaths.size > 0;
  }

  dispose(): void {
    this.clearTimer();
    this.dirtyPaths.clear();
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}

// ============================================================================
// F048: Per-Workspace Editor UI State Persistence
// ============================================================================

export interface CursorPosition {
  line: number;
  column: number;
}

export interface ScrollPosition {
  top: number;
  left: number;
}

export interface WorkspaceUIState {
  workspaceId: string;
  openTabs: string[];
  activeTab: string | null;
  cursors: Record<string, CursorPosition>;
  scrolls: Record<string, ScrollPosition>;
  expandedFolders: string[];
  updatedAt: number;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

class InMemoryStorage implements StorageLike {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

/**
 * F048: Persists open tabs, active tab, cursor positions, scroll offsets, and expanded folders per workspace.
 */
export class WorkspaceUIStateStore {
  private readonly storage: StorageLike;
  private readonly keyPrefix: string;

  constructor(options?: { storage?: StorageLike; keyPrefix?: string }) {
    if (options?.storage) {
      this.storage = options.storage;
    } else if (
      typeof window !== 'undefined' &&
      typeof window.localStorage?.getItem === 'function'
    ) {
      this.storage = window.localStorage;
    } else {
      this.storage = new InMemoryStorage();
    }
    this.keyPrefix = options?.keyPrefix ?? 'prismvue:ui-state:';
  }

  private key(workspaceId: string): string {
    return `${this.keyPrefix}${workspaceId}`;
  }

  save(state: Omit<WorkspaceUIState, 'updatedAt'>): WorkspaceUIState {
    const full: WorkspaceUIState = {
      ...state,
      openTabs: [...state.openTabs],
      cursors: { ...state.cursors },
      scrolls: { ...state.scrolls },
      expandedFolders: [...state.expandedFolders],
      updatedAt: Date.now(),
    };
    this.storage.setItem(this.key(state.workspaceId), JSON.stringify(full));
    return full;
  }

  load(workspaceId: string): WorkspaceUIState | undefined {
    const raw = this.storage.getItem(this.key(workspaceId));
    if (!raw) return undefined;
    try {
      return JSON.parse(raw) as WorkspaceUIState;
    } catch {
      return undefined;
    }
  }

  private loadOrInit(workspaceId: string): WorkspaceUIState {
    return (
      this.load(workspaceId) ?? {
        workspaceId,
        openTabs: [],
        activeTab: null,
        cursors: {},
        scrolls: {},
        expandedFolders: [],
        updatedAt: Date.now(),
      }
    );
  }

  updateTabState(
    workspaceId: string,
    patch: Partial<Omit<WorkspaceUIState, 'workspaceId' | 'updatedAt'>>
  ): WorkspaceUIState {
    const current = this.loadOrInit(workspaceId);
    return this.save({
      workspaceId,
      openTabs: patch.openTabs ?? current.openTabs,
      activeTab: patch.activeTab !== undefined ? patch.activeTab : current.activeTab,
      cursors: patch.cursors ?? current.cursors,
      scrolls: patch.scrolls ?? current.scrolls,
      expandedFolders: patch.expandedFolders ?? current.expandedFolders,
    });
  }

  setCursor(workspaceId: string, path: string, cursor: CursorPosition): WorkspaceUIState {
    const current = this.loadOrInit(workspaceId);
    current.cursors[normalizePath(path)] = { ...cursor };
    return this.save(current);
  }

  setScroll(workspaceId: string, path: string, scroll: ScrollPosition): WorkspaceUIState {
    const current = this.loadOrInit(workspaceId);
    current.scrolls[normalizePath(path)] = { ...scroll };
    return this.save(current);
  }

  remove(workspaceId: string): void {
    this.storage.removeItem(this.key(workspaceId));
  }
}

// ============================================================================
// F049: Reactive VFS Event Bus
// ============================================================================

export type VFSEventListener = (event: FileSystemEvent) => void;

/**
 * F049: Reactive event bus for VFS lifecycle events (`create`, `update`, `delete`, `rename`).
 */
export class VFSEventBus {
  private listeners: Record<FileSystemEvent['type'], Set<VFSEventListener>> = {
    create: new Set(),
    update: new Set(),
    delete: new Set(),
    rename: new Set(),
  };
  private anyListeners = new Set<VFSEventListener>();

  onCreate(listener: VFSEventListener): () => void {
    this.listeners.create.add(listener);
    return () => {
      this.listeners.create.delete(listener);
    };
  }

  onUpdate(listener: VFSEventListener): () => void {
    this.listeners.update.add(listener);
    return () => {
      this.listeners.update.delete(listener);
    };
  }

  onDelete(listener: VFSEventListener): () => void {
    this.listeners.delete.add(listener);
    return () => {
      this.listeners.delete.delete(listener);
    };
  }

  onRename(listener: VFSEventListener): () => void {
    this.listeners.rename.add(listener);
    return () => {
      this.listeners.rename.delete(listener);
    };
  }

  onAny(listener: VFSEventListener): () => void {
    this.anyListeners.add(listener);
    return () => {
      this.anyListeners.delete(listener);
    };
  }

  emit(
    event: Omit<FileSystemEvent, 'timestamp'> & { timestamp?: number }
  ): FileSystemEvent {
    const fullEvent: FileSystemEvent = {
      ...event,
      path: normalizePath(event.path),
      ...(event.oldPath ? { oldPath: normalizePath(event.oldPath) } : {}),
      timestamp: event.timestamp ?? Date.now(),
    };

    for (const listener of this.listeners[fullEvent.type]) {
      listener(fullEvent);
    }
    for (const listener of this.anyListeners) {
      listener(fullEvent);
    }

    return fullEvent;
  }

  clear(): void {
    this.listeners.create.clear();
    this.listeners.update.clear();
    this.listeners.delete.clear();
    this.listeners.rename.clear();
    this.anyListeners.clear();
  }
}
