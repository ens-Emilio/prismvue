import {
  cloneFileMap,
  createVirtualFile,
  normalizePath,
  type VirtualFile,
} from './types';
import {
  createBinaryVirtualFile,
  decodeBinaryContent,
  isBinaryPath,
} from './binary';

export interface FSWritableFileStreamLike {
  write(data: string | Uint8Array | ArrayBuffer): Promise<void>;
  close(): Promise<void>;
}

export interface FSFileLike {
  name: string;
  size: number;
  lastModified: number;
  text(): Promise<string>;
  arrayBuffer(): Promise<ArrayBuffer>;
}

export interface FSFileHandleLike {
  readonly kind: 'file';
  readonly name: string;
  getFile(): Promise<FSFileLike>;
  createWritable(): Promise<FSWritableFileStreamLike>;
}

export interface FSDirectoryHandleLike {
  readonly kind: 'directory';
  readonly name: string;
  entries(): AsyncIterableIterator<[string, FSFileHandleLike | FSDirectoryHandleLike]>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FSFileHandleLike>;
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<FSDirectoryHandleLike>;
  removeEntry(name: string, options?: { recursive?: boolean }): Promise<void>;
}

export type SyncDiffStatus =
  | 'added-local'
  | 'added-vfs'
  | 'modified'
  | 'deleted-local'
  | 'deleted-vfs'
  | 'unchanged';

export interface SyncDiffEntry {
  path: string;
  status: SyncDiffStatus;
  localModifiedAt?: number;
  vfsModifiedAt?: number;
  localHash?: string;
  vfsHash?: string;
}

export interface SyncDiffResult {
  entries: SyncDiffEntry[];
  hasChanges: boolean;
}

export interface SyncPullResult {
  files: Map<string, VirtualFile>;
  added: string[];
  updated: string[];
  deleted: string[];
}

export interface SyncPushResult {
  written: string[];
  deleted: string[];
}

export interface SyncOptions {
  ignoreNames?: string[];
}

export type ConflictReason =
  | 'both-modified'
  | 'modified-deleted-local'
  | 'modified-deleted-vfs';

export interface SyncConflict {
  path: string;
  localContent?: string;
  vfsContent?: string;
  baseContent?: string;
  localModifiedAt?: number;
  vfsModifiedAt?: number;
  reason: ConflictReason;
}

export type ConflictResolutionStrategy = 'local' | 'vfs' | 'manual';

export interface ConflictResolution {
  path: string;
  strategy: ConflictResolutionStrategy;
  resolvedContent?: string;
  deleted: boolean;
}

export interface WatchPollResult {
  changedLocal: string[];
  deletedLocal: string[];
  conflicts: SyncConflict[];
}

const DEFAULT_IGNORES = new Set(['node_modules', '.git', 'dist', '.DS_Store', '.turbo']);

function hashContent(content: string): string {
  let hash = 2166136261;
  for (let i = 0; i < content.length; i++) {
    hash ^= content.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/**
 * F027: Three-way conflict detector comparing local disk files, VFS files, and the last synced base.
 */
export function detectConflicts(
  localFiles: Map<string, VirtualFile>,
  vfsFiles: Map<string, VirtualFile>,
  baseFiles: Map<string, VirtualFile> = new Map()
): SyncConflict[] {
  const allPaths = new Set<string>();
  for (const [p, f] of localFiles) if (!f.isDirectory) allPaths.add(normalizePath(p));
  for (const [p, f] of vfsFiles) if (!f.isDirectory) allPaths.add(normalizePath(p));
  for (const [p, f] of baseFiles) if (!f.isDirectory) allPaths.add(normalizePath(p));

  const conflicts: SyncConflict[] = [];

  for (const path of allPaths) {
    const local = localFiles.get(path);
    const vfs = vfsFiles.get(path);
    const base = baseFiles.get(path);

    const localContent = local?.content;
    const vfsContent = vfs?.content;
    const baseContent = base?.content;

    if (local && vfs) {
      if (localContent === vfsContent) continue;
      const localChanged = base ? localContent !== baseContent : true;
      const vfsChanged = base ? vfsContent !== baseContent : true;
      if (localChanged && vfsChanged) {
        conflicts.push({
          path,
          localContent,
          vfsContent,
          baseContent,
          localModifiedAt: local.modifiedAt,
          vfsModifiedAt: vfs.modifiedAt,
          reason: 'both-modified',
        });
      }
    } else if (local && !vfs && base) {
      if (localContent !== baseContent) {
        conflicts.push({
          path,
          localContent,
          baseContent,
          localModifiedAt: local.modifiedAt,
          reason: 'modified-deleted-vfs',
        });
      }
    } else if (!local && vfs && base) {
      if (vfsContent !== baseContent) {
        conflicts.push({
          path,
          vfsContent,
          baseContent,
          vfsModifiedAt: vfs.modifiedAt,
          reason: 'modified-deleted-local',
        });
      }
    }
  }

  return conflicts.sort((a, b) => a.path.localeCompare(b.path));
}

/**
 * F027: Resolves a detected sync conflict using `'local'`, `'vfs'`, or `'manual'` strategy.
 */
export function resolveConflict(
  conflict: SyncConflict,
  strategy: ConflictResolutionStrategy,
  manualContent?: string
): ConflictResolution {
  if (strategy === 'local') {
    if (conflict.localContent === undefined) {
      return { path: conflict.path, strategy, deleted: true };
    }
    return {
      path: conflict.path,
      strategy,
      resolvedContent: conflict.localContent,
      deleted: false,
    };
  }

  if (strategy === 'vfs') {
    if (conflict.vfsContent === undefined) {
      return { path: conflict.path, strategy, deleted: true };
    }
    return {
      path: conflict.path,
      strategy,
      resolvedContent: conflict.vfsContent,
      deleted: false,
    };
  }

  if (manualContent === undefined) {
    throw new Error(`Manual resolution for "${conflict.path}" requires manualContent`);
  }

  return {
    path: conflict.path,
    strategy: 'manual',
    resolvedContent: manualContent,
    deleted: false,
  };
}

/**
 * F026 & F027: Bidirectional sync manager and polling watcher for the File System Access API.
 */
export class LocalFolderSyncManager {
  private readonly rootHandle: FSDirectoryHandleLike;
  private readonly ignoreNames: Set<string>;
  private lastSyncedBase: Map<string, VirtualFile> = new Map();
  private watchTimer: ReturnType<typeof setInterval> | null = null;

  constructor(directoryHandle: FSDirectoryHandleLike, options?: SyncOptions) {
    this.rootHandle = directoryHandle;
    this.ignoreNames = new Set(options?.ignoreNames ?? DEFAULT_IGNORES);
  }

  getLastSyncedBase(): Map<string, VirtualFile> {
    return cloneFileMap(this.lastSyncedBase);
  }

  setLastSyncedBase(files: Map<string, VirtualFile>): void {
    this.lastSyncedBase = cloneFileMap(files);
  }

  async readLocalFiles(): Promise<Map<string, VirtualFile>> {
    const result = new Map<string, VirtualFile>();
    await this.traverseDirectory(this.rootHandle, '', result);
    return result;
  }

  private async traverseDirectory(
    dirHandle: FSDirectoryHandleLike,
    prefix: string,
    acc: Map<string, VirtualFile>
  ): Promise<void> {
    for await (const [name, handle] of dirHandle.entries()) {
      if (this.ignoreNames.has(name)) continue;
      const relPath = prefix ? `${prefix}/${name}` : name;

      if (handle.kind === 'directory') {
        await this.traverseDirectory(handle, relPath, acc);
      } else {
        const file = await handle.getFile();
        if (isBinaryPath(relPath)) {
          const buffer = await file.arrayBuffer();
          acc.set(relPath, createBinaryVirtualFile(relPath, new Uint8Array(buffer), file.lastModified));
        } else {
          const content = await file.text();
          acc.set(
            relPath,
            createVirtualFile(relPath, content, {
              size: file.size,
              modifiedAt: file.lastModified,
              createdAt: file.lastModified,
              encoding: 'utf-8',
            })
          );
        }
      }
    }
  }

  async diff(vfsFiles: Map<string, VirtualFile>): Promise<SyncDiffResult> {
    const localFiles = await this.readLocalFiles();
    const allPaths = new Set<string>();
    for (const [p, f] of localFiles) if (!f.isDirectory) allPaths.add(normalizePath(p));
    for (const [p, f] of vfsFiles) if (!f.isDirectory) allPaths.add(normalizePath(p));

    const entries: SyncDiffEntry[] = [];
    let hasChanges = false;

    for (const path of Array.from(allPaths).sort()) {
      const local = localFiles.get(path);
      const vfs = vfsFiles.get(path);
      const inBase = this.lastSyncedBase.has(path);

      if (local && !vfs) {
        const status: SyncDiffStatus = inBase ? 'deleted-vfs' : 'added-local';
        hasChanges = true;
        entries.push({
          path,
          status,
          localModifiedAt: local.modifiedAt,
          localHash: hashContent(local.content),
        });
      } else if (!local && vfs) {
        const status: SyncDiffStatus = inBase ? 'deleted-local' : 'added-vfs';
        hasChanges = true;
        entries.push({
          path,
          status,
          vfsModifiedAt: vfs.modifiedAt,
          vfsHash: hashContent(vfs.content),
        });
      } else if (local && vfs) {
        const localHash = hashContent(local.content);
        const vfsHash = hashContent(vfs.content);
        const status: SyncDiffStatus = localHash === vfsHash ? 'unchanged' : 'modified';
        if (status !== 'unchanged') hasChanges = true;
        entries.push({
          path,
          status,
          localModifiedAt: local.modifiedAt,
          vfsModifiedAt: vfs.modifiedAt,
          localHash,
          vfsHash,
        });
      }
    }

    return { entries, hasChanges };
  }

  async pull(vfsFiles: Map<string, VirtualFile>): Promise<SyncPullResult> {
    const localFiles = await this.readLocalFiles();
    const nextFiles = cloneFileMap(vfsFiles);
    const added: string[] = [];
    const updated: string[] = [];
    const deleted: string[] = [];

    for (const [path, localFile] of localFiles.entries()) {
      const existing = nextFiles.get(path);
      if (!existing) {
        nextFiles.set(path, { ...localFile });
        added.push(path);
      } else if (existing.content !== localFile.content) {
        nextFiles.set(path, { ...localFile });
        updated.push(path);
      }
    }

    for (const [path, vfsFile] of Array.from(nextFiles.entries())) {
      if (vfsFile.isDirectory) continue;
      if (!localFiles.has(path) && this.lastSyncedBase.has(path)) {
        nextFiles.delete(path);
        deleted.push(path);
      }
    }

    this.lastSyncedBase = cloneFileMap(localFiles);
    return { files: nextFiles, added, updated, deleted };
  }

  async push(vfsFiles: Map<string, VirtualFile>): Promise<SyncPushResult> {
    const localFiles = await this.readLocalFiles();
    const written: string[] = [];
    const deleted: string[] = [];

    for (const [rawPath, vfsFile] of vfsFiles.entries()) {
      if (vfsFile.isDirectory) continue;
      const path = normalizePath(rawPath);
      const existing = localFiles.get(path);
      if (existing && existing.content === vfsFile.content) continue;

      await this.writeFileToHandle(path, vfsFile);
      written.push(path);
    }

    for (const path of localFiles.keys()) {
      if (!vfsFiles.has(path) && this.lastSyncedBase.has(path)) {
        await this.removeFileFromHandle(path);
        deleted.push(path);
      }
    }

    const syncedSnapshot = new Map<string, VirtualFile>();
    for (const [rawPath, vfsFile] of vfsFiles.entries()) {
      if (!vfsFile.isDirectory) {
        syncedSnapshot.set(normalizePath(rawPath), { ...vfsFile });
      }
    }
    this.lastSyncedBase = syncedSnapshot;

    return { written, deleted };
  }

  async pollOnce(vfsFiles: Map<string, VirtualFile>): Promise<WatchPollResult> {
    const localFiles = await this.readLocalFiles();
    const changedLocal: string[] = [];
    const deletedLocal: string[] = [];

    for (const [path, localFile] of localFiles.entries()) {
      const base = this.lastSyncedBase.get(path);
      if (!base || base.content !== localFile.content) {
        changedLocal.push(path);
      }
    }

    for (const path of this.lastSyncedBase.keys()) {
      if (!localFiles.has(path)) {
        deletedLocal.push(path);
      }
    }

    const conflicts = detectConflicts(localFiles, vfsFiles, this.lastSyncedBase);
    return { changedLocal, deletedLocal, conflicts };
  }

  startWatch(
    getVfsFiles: () => Map<string, VirtualFile>,
    onUpdate: (result: WatchPollResult) => void,
    intervalMs: number = 1500
  ): void {
    this.stopWatch();
    this.watchTimer = setInterval(() => {
      void this.pollOnce(getVfsFiles()).then((res) => {
        if (
          res.changedLocal.length > 0 ||
          res.deletedLocal.length > 0 ||
          res.conflicts.length > 0
        ) {
          onUpdate(res);
        }
      });
    }, intervalMs);
  }

  stopWatch(): void {
    if (this.watchTimer !== null) {
      clearInterval(this.watchTimer);
      this.watchTimer = null;
    }
  }

  private async writeFileToHandle(path: string, file: VirtualFile): Promise<void> {
    const parts = normalizePath(path).split('/');
    const fileName = parts.pop();
    if (!fileName) return;

    let currentDir = this.rootHandle;
    for (const dirName of parts) {
      currentDir = await currentDir.getDirectoryHandle(dirName, { create: true });
    }

    const fileHandle = await currentDir.getFileHandle(fileName, { create: true });
    const writable = await fileHandle.createWritable();
    try {
      if (file.encoding === 'base64' || isBinaryPath(path)) {
        await writable.write(decodeBinaryContent(file.content));
      } else {
        await writable.write(file.content);
      }
    } finally {
      await writable.close();
    }
  }

  private async removeFileFromHandle(path: string): Promise<void> {
    const parts = normalizePath(path).split('/');
    const fileName = parts.pop();
    if (!fileName) return;

    let currentDir = this.rootHandle;
    for (const dirName of parts) {
      currentDir = await currentDir.getDirectoryHandle(dirName, { create: false });
    }
    await currentDir.removeEntry(fileName, { recursive: false });
  }
}
