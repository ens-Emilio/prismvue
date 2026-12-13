/**
 * Real-time VFS synchronization over Yjs (Y.Map<Y.Text>) and local project export.
 *
 * Covers: F153, F173.
 */

import * as Y from 'yjs';

export interface VfsFileMeta {
  createdAt: number;
  updatedAt: number;
  updatedBy?: string;
  language?: string;
}

export type VfsSyncEventType = 'create' | 'update' | 'rename' | 'delete';

export interface VfsSyncEvent {
  type: VfsSyncEventType;
  path: string;
  oldPath?: string;
  content?: string;
  origin?: unknown;
  timestamp: number;
}

export interface YjsVfsSyncOptions {
  /** Y.Map name for file contents (default: 'vfs:files') */
  filesMapName?: string;
  /** Y.Map name for file metadata (default: 'vfs:meta') */
  metaMapName?: string;
}

function normalizeVfsPath(path: string): string {
  return path.replace(/^\/+/, '').replace(/\/{2,}/g, '/');
}

function inferLanguage(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  switch (ext) {
    case 'vue':
      return 'vue';
    case 'ts':
    case 'mts':
    case 'cts':
      return 'typescript';
    case 'js':
    case 'mjs':
    case 'cjs':
      return 'javascript';
    case 'css':
      return 'css';
    case 'scss':
      return 'scss';
    case 'html':
      return 'html';
    case 'json':
      return 'json';
    case 'md':
      return 'markdown';
    default:
      return 'plaintext';
  }
}

/**
 * F153: Synchronizes VFS file creation, editing, renaming, and deletion
 * across peers using a Y.Map<Y.Text> inside a shared Y.Doc.
 */
export class YjsVfsSync {
  private readonly doc: Y.Doc;
  private readonly filesMap: Y.Map<Y.Text>;
  private readonly metaMap: Y.Map<VfsFileMeta>;
  private readonly listeners: Set<(event: VfsSyncEvent) => void> = new Set();
  private readonly textObservers: Map<string, { yText: Y.Text; observer: (event: Y.YTextEvent, tx: Y.Transaction) => void }> =
    new Map();
  private readonly mapObserver: (event: Y.YMapEvent<Y.Text>, tx: Y.Transaction) => void;

  constructor(doc: Y.Doc, options?: YjsVfsSyncOptions) {
    this.doc = doc;
    this.filesMap = doc.getMap<Y.Text>(options?.filesMapName ?? 'vfs:files');
    this.metaMap = doc.getMap<VfsFileMeta>(options?.metaMapName ?? 'vfs:meta');

    // Attach observers to any pre-existing files in the Y.Doc
    this.filesMap.forEach((yText, path) => {
      this.attachTextObserver(path, yText);
    });

    this.mapObserver = (event: Y.YMapEvent<Y.Text>, tx: Y.Transaction) => {
      // Detect rename when a transaction explicitly tags origin as { rename: { oldPath, newPath } }
      const renameInfo =
        tx.origin && typeof tx.origin === 'object' && 'rename' in (tx.origin as Record<string, unknown>)
          ? (tx.origin as { rename?: { oldPath: string; newPath: string } }).rename
          : undefined;

      event.changes.keys.forEach((change, key) => {
        if (change.action === 'add') {
          const yText = this.filesMap.get(key);
          if (yText) {
            this.attachTextObserver(key, yText);
            if (!renameInfo || renameInfo.newPath !== key) {
              this.emit({
                type: 'create',
                path: key,
                content: yText.toString(),
                origin: tx.origin,
                timestamp: Date.now(),
              });
            }
          }
        } else if (change.action === 'delete') {
          this.detachTextObserver(key);
          if (!renameInfo || renameInfo.oldPath !== key) {
            this.emit({
              type: 'delete',
              path: key,
              origin: tx.origin,
              timestamp: Date.now(),
            });
          }
        } else if (change.action === 'update') {
          const yText = this.filesMap.get(key);
          if (yText) {
            this.detachTextObserver(key);
            this.attachTextObserver(key, yText);
            this.emit({
              type: 'update',
              path: key,
              content: yText.toString(),
              origin: tx.origin,
              timestamp: Date.now(),
            });
          }
        }
      });

      if (renameInfo) {
        const yText = this.filesMap.get(renameInfo.newPath);
        this.emit({
          type: 'rename',
          path: renameInfo.newPath,
          oldPath: renameInfo.oldPath,
          content: yText?.toString(),
          origin: tx.origin,
          timestamp: Date.now(),
        });
      }
    };

    this.filesMap.observe(this.mapObserver);
  }

  private attachTextObserver(path: string, yText: Y.Text): void {
    if (this.textObservers.has(path)) return;
    const observer = (_event: Y.YTextEvent, tx: Y.Transaction) => {
      this.emit({
        type: 'update',
        path,
        content: yText.toString(),
        origin: tx.origin,
        timestamp: Date.now(),
      });
    };
    yText.observe(observer);
    this.textObservers.set(path, { yText, observer });
  }

  private detachTextObserver(path: string): void {
    const entry = this.textObservers.get(path);
    if (!entry) return;
    entry.yText.unobserve(entry.observer);
    this.textObservers.delete(path);
  }

  private emit(event: VfsSyncEvent): void {
    this.listeners.forEach((cb) => cb(event));
  }

  getDoc(): Y.Doc {
    return this.doc;
  }

  /** Create a new file in the shared VFS. */
  createFile(path: string, content = '', actorId?: string): Y.Text {
    const normalized = normalizeVfsPath(path);
    if (!normalized) {
      throw new Error('File path cannot be empty');
    }

    let yText!: Y.Text;
    this.doc.transact(() => {
      yText = new Y.Text(content);
      this.filesMap.set(normalized, yText);
      const now = Date.now();
      this.metaMap.set(normalized, {
        createdAt: now,
        updatedAt: now,
        updatedBy: actorId,
        language: inferLanguage(normalized),
      });
    }, actorId ?? 'local');

    return yText;
  }

  /** Replace the content of an existing file (or create it if missing). */
  updateFile(path: string, content: string, actorId?: string): void {
    const normalized = normalizeVfsPath(path);
    const existing = this.filesMap.get(normalized);
    if (!existing) {
      this.createFile(normalized, content, actorId);
      return;
    }

    if (existing.toString() === content) return;

    this.doc.transact(() => {
      existing.delete(0, existing.length);
      existing.insert(0, content);
      const prevMeta = this.metaMap.get(normalized);
      const now = Date.now();
      this.metaMap.set(normalized, {
        createdAt: prevMeta?.createdAt ?? now,
        updatedAt: now,
        updatedBy: actorId,
        language: prevMeta?.language ?? inferLanguage(normalized),
      });
    }, actorId ?? 'local');
  }

  /** Apply an incremental character-level CRDT edit to an existing file. */
  applyEdit(
    path: string,
    index: number,
    deleteCount: number,
    insertText: string,
    actorId?: string
  ): void {
    const normalized = normalizeVfsPath(path);
    const yText = this.filesMap.get(normalized);
    if (!yText) {
      throw new Error(`File not found in VFS: ${normalized}`);
    }

    this.doc.transact(() => {
      if (deleteCount > 0) {
        yText.delete(index, deleteCount);
      }
      if (insertText.length > 0) {
        yText.insert(index, insertText);
      }
      const prevMeta = this.metaMap.get(normalized);
      const now = Date.now();
      this.metaMap.set(normalized, {
        createdAt: prevMeta?.createdAt ?? now,
        updatedAt: now,
        updatedBy: actorId,
        language: prevMeta?.language ?? inferLanguage(normalized),
      });
    }, actorId ?? 'local');
  }

  /** Rename a file atomically in a single Yjs transaction. */
  renameFile(oldPath: string, newPath: string, actorId?: string): boolean {
    const normOld = normalizeVfsPath(oldPath);
    const normNew = normalizeVfsPath(newPath);
    if (!normOld || !normNew || normOld === normNew) return false;

    const existing = this.filesMap.get(normOld);
    if (!existing) return false;

    const content = existing.toString();
    const prevMeta = this.metaMap.get(normOld);

    this.doc.transact(
      () => {
        const nextText = new Y.Text(content);
        this.filesMap.set(normNew, nextText);
        this.filesMap.delete(normOld);

        const now = Date.now();
        this.metaMap.set(normNew, {
          createdAt: prevMeta?.createdAt ?? now,
          updatedAt: now,
          updatedBy: actorId,
          language: inferLanguage(normNew),
        });
        this.metaMap.delete(normOld);
      },
      { actorId: actorId ?? 'local', rename: { oldPath: normOld, newPath: normNew } }
    );

    return true;
  }

  /** Delete a file from the shared VFS. */
  deleteFile(path: string, actorId?: string): boolean {
    const normalized = normalizeVfsPath(path);
    if (!this.filesMap.has(normalized)) return false;

    this.doc.transact(() => {
      this.filesMap.delete(normalized);
      this.metaMap.delete(normalized);
    }, actorId ?? 'local');

    return true;
  }

  hasFile(path: string): boolean {
    return this.filesMap.has(normalizeVfsPath(path));
  }

  getFile(path: string): string | undefined {
    return this.filesMap.get(normalizeVfsPath(path))?.toString();
  }

  getFileText(path: string): Y.Text | undefined {
    return this.filesMap.get(normalizeVfsPath(path));
  }

  getFileMeta(path: string): VfsFileMeta | undefined {
    return this.metaMap.get(normalizeVfsPath(path));
  }

  listFiles(): string[] {
    return Array.from(this.filesMap.keys()).sort();
  }

  /** Return a plain key-value snapshot of all files in the VFS. */
  getSnapshot(): Record<string, string> {
    const snapshot: Record<string, string> = {};
    this.listFiles().forEach((path) => {
      const yText = this.filesMap.get(path);
      if (yText) {
        snapshot[path] = yText.toString();
      }
    });
    return snapshot;
  }

  /** Bulk-load a plain file map into the Yjs VFS. */
  loadFromSnapshot(files: Record<string, string>, actorId?: string): void {
    this.doc.transact(() => {
      const now = Date.now();
      for (const [rawPath, content] of Object.entries(files)) {
        const path = normalizeVfsPath(rawPath);
        if (!path) continue;
        const existing = this.filesMap.get(path);
        if (existing) {
          if (existing.toString() !== content) {
            existing.delete(0, existing.length);
            existing.insert(0, content);
          }
        } else {
          this.filesMap.set(path, new Y.Text(content));
        }
        this.metaMap.set(path, {
          createdAt: now,
          updatedAt: now,
          updatedBy: actorId,
          language: inferLanguage(path),
        });
      }
    }, actorId ?? 'local');
  }

  onChange(listener: (event: VfsSyncEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  destroy(): void {
    this.filesMap.unobserve(this.mapObserver);
    this.textObservers.forEach(({ yText, observer }) => {
      yText.unobserve(observer);
    });
    this.textObservers.clear();
    this.listeners.clear();
  }
}

export interface ExportCollabProjectOptions {
  projectName: string;
  roomName?: string;
  exportedBy?: string;
  exportedAt?: number;
  includeMetadata?: boolean;
  filesMapName?: string;
  metaMapName?: string;
}

export interface ExportedLocalProject {
  id: string;
  name: string;
  files: Record<string, string>;
  fileCount: number;
  totalBytes: number;
  createdAt: number;
  sourceRoom?: string;
  exportedBy?: string;
  fileMetadata?: Record<string, VfsFileMeta>;
}

/**
 * F173: Export the current state of a collaborative session (Y.Doc or YjsVfsSync)
 * as a standalone local project snapshot ready to be saved or forked.
 */
export function exportCollabSessionAsProject(
  source: Y.Doc | YjsVfsSync,
  options: ExportCollabProjectOptions
): ExportedLocalProject {
  const doc = source instanceof YjsVfsSync ? source.getDoc() : source;
  const filesMap = doc.getMap<Y.Text>(options.filesMapName ?? 'vfs:files');
  const metaMap = doc.getMap<VfsFileMeta>(options.metaMapName ?? 'vfs:meta');

  const files: Record<string, string> = {};
  const fileMetadata: Record<string, VfsFileMeta> = {};
  let totalBytes = 0;

  const sortedPaths = Array.from(filesMap.keys()).sort();
  for (const path of sortedPaths) {
    const yText = filesMap.get(path);
    if (!yText) continue;
    const content = yText.toString();
    files[path] = content;
    totalBytes += new TextEncoder().encode(content).byteLength;

    if (options.includeMetadata) {
      const meta = metaMap.get(path);
      if (meta) {
        fileMetadata[path] = { ...meta };
      }
    }
  }

  const createdAt = options.exportedAt ?? Date.now();
  const slug = options.projectName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'collab-project';

  return {
    id: `local-${slug}-${createdAt.toString(36)}`,
    name: options.projectName,
    files,
    fileCount: sortedPaths.length,
    totalBytes,
    createdAt,
    ...(options.roomName ? { sourceRoom: options.roomName } : {}),
    ...(options.exportedBy ? { exportedBy: options.exportedBy } : {}),
    ...(options.includeMetadata ? { fileMetadata } : {}),
  };
}
